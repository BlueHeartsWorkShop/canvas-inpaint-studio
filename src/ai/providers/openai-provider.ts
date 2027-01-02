import { errorFromResponse, fetchOrExplain } from '../errors';
import { fitOpenAISize, resizePng } from '../image-size';
import {
  base64ToBlob,
  type ConnectionResult,
  type InpaintProviderPlugin,
  type InpaintProviderSettings,
} from '../plugin';

const OPENAI_URL = 'https://api.openai.com/v1';
export const OPENAI_MODELS = [
  { label: '빠름 (gpt-image-2.6-flare)', value: 'gpt-image-2.6-flare' },
  { label: '고품질 (gpt-image-2.6-sunburst)', value: 'gpt-image-2.6-sunburst' },
];

/** Older saved model names were shut down by OpenAI, so only listed ones are used. */
const modelOf = (settings: InpaintProviderSettings) =>
  OPENAI_MODELS.find((m) => m.value === settings.model)?.value ?? 'gpt-image-2.6-flare';

/** Checks the key with a free model lookup. Billing is only verified on the first run. */
export async function testOpenAIConnection(
  settings: InpaintProviderSettings,
  signal?: AbortSignal,
): Promise<ConnectionResult> {
  const res = await fetchOrExplain(`${OPENAI_URL}/models/${modelOf(settings)}`, {
    headers: { Authorization: `Bearer ${String(settings.apiKey ?? '').trim()}` },
    signal,
  });
  // Restricted keys may not read models but can still generate images.
  if (res.status === 403) return { ok: true, message: '키를 확인했습니다. 권한은 첫 실행 때 확인됩니다.' };
  if (!res.ok) throw await errorFromResponse(res, 'OpenAI');
  return { ok: true, message: '키를 확인했습니다.' };
}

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
  description: 'OpenAI 이미지 편집 API를 씁니다. 그림이 OpenAI로 전송되고 요금은 내 계정에 청구됩니다.',
  fields: [
    { key: 'apiKey', label: 'API 키', type: 'password', placeholder: 'sk-...', required: true },
    { key: 'model', label: '모델', type: 'select', defaultValue: 'gpt-image-2.6-flare', options: OPENAI_MODELS },
  ],
  validateSettings(settings) {
    const apiKey = String(settings.apiKey ?? '').trim();
    if (!apiKey) return 'OpenAI API Key를 입력하세요.';
    return null;
  },
  async execute(request) {
    const apiKey = String(request.settings.apiKey ?? '').trim();
    const model = modelOf(request.settings);
    const size = fitOpenAISize(request.width, request.height);

    const form = new FormData();
    form.append('model', model);
    form.append('prompt', request.prompt);
    form.append('size', `${size.width}x${size.height}`);
    form.append('image', await resizePng(request.imageBlob, size.width, size.height), 'image.png');
    const openAIMaskBlob = await toOpenAIMaskBlob(request.maskBlob, size.width, size.height);
    form.append('mask', openAIMaskBlob, 'mask.png');

    const res = await fetchOrExplain(`${OPENAI_URL}/images/edits`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: form,
      signal: request.signal,
    });

    if (!res.ok) throw await errorFromResponse(res, 'OpenAI');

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
