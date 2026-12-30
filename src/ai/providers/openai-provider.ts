import { base64ToBlob, type InpaintProviderPlugin } from '../plugin';

async function toOpenAIMaskBlob(maskBlob: Blob, width: number, height: number): Promise<Blob> {
  if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return maskBlob;
  }
  const url = URL.createObjectURL(maskBlob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = (e) => reject(e);
      image.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return maskBlob;
    ctx.drawImage(img, 0, 0, width, height);
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i] ?? 0;
      data[i + 3] = r >= 128 ? 0 : 255;
    }
    ctx.putImageData(imgData, 0, 0);
    return await new Promise<Blob>((resolve) => {
      canvas.toBlob((blob) => {
        resolve(blob ?? maskBlob);
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const openAIImagesProvider: InpaintProviderPlugin = {
  id: 'openai-images',
  name: 'OpenAI Images Edit',
  description: 'OpenAI /v1/images/edits API로 실제 인페인팅/아웃페인팅을 호출합니다 (API 키는 브라우저 메모리/세션에만 유지).',
  fields: [
    {
      key: 'apiKey',
      label: 'API Key',
      type: 'password',
      placeholder: 'sk-...',
      required: true,
    },
    {
      key: 'model',
      label: '모델',
      type: 'select',
      defaultValue: 'gpt-image-1',
      options: [
        { label: 'gpt-image-1', value: 'gpt-image-1' },
        { label: 'dall-e-2', value: 'dall-e-2' },
      ],
    },
    {
      key: 'baseUrl',
      label: 'Base URL (선택)',
      type: 'url',
      defaultValue: 'https://api.openai.com/v1',
      placeholder: 'https://api.openai.com/v1',
    },
  ],
  validateSettings(settings) {
    const apiKey = String(settings.apiKey ?? '').trim();
    if (!apiKey) return 'OpenAI API Key를 입력하세요.';
    return null;
  },
  async execute(request) {
    const apiKey = String(request.settings.apiKey ?? '').trim();
    const model = String(request.settings.model ?? 'gpt-image-1');
    const baseUrl = String(request.settings.baseUrl ?? 'https://api.openai.com/v1').replace(/\/+$/, '');

    const form = new FormData();
    form.append('model', model);
    form.append('prompt', request.prompt);
    form.append('image', request.imageBlob, 'image.png');
    const openAIMaskBlob = await toOpenAIMaskBlob(request.maskBlob, request.width, request.height);
    form.append('mask', openAIMaskBlob, 'mask.png');
    if (model === 'dall-e-2') {
      form.append('response_format', 'b64_json');
    }

    const res = await fetch(`${baseUrl}/images/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: request.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`OpenAI API 오류 (${res.status}): ${errText}`);
    }

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string; url?: string; revised_prompt?: string }>;
    };
    const item = json.data?.[0];
    if (!item) throw new Error('OpenAI 응답에 이미지 데이터가 없습니다.');

    if (item.b64_json) {
      const imageBlob = await base64ToBlob(item.b64_json, 'image/png');
      return {
        imageBlob,
        width: request.width,
        height: request.height,
        revisedPrompt: item.revised_prompt,
      };
    }

    if (item.url) {
      const imgRes = await fetch(item.url, { signal: request.signal });
      if (!imgRes.ok) throw new Error(`결과 이미지 다운로드 실패 (${imgRes.status})`);
      return {
        imageBlob: await imgRes.blob(),
        width: request.width,
        height: request.height,
        revisedPrompt: item.revised_prompt,
      };
    }

    throw new Error('OpenAI 응답 형식을 해석할 수 없습니다.');
  },
};
