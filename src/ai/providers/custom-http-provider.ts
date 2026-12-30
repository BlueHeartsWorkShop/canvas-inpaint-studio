import { base64ToBlob, blobToDataURL, type InpaintProviderPlugin } from '../plugin';

export const customHttpProvider: InpaintProviderPlugin = {
  id: 'custom-http',
  name: 'Custom HTTP Endpoint',
  description: '로컬(ComfyUI/A1111/자체 프록시) 또는 외부 AI HTTP 엔드포인트에 연결합니다.',
  fields: [
    {
      key: 'endpoint',
      label: 'Endpoint URL',
      type: 'url',
      placeholder: 'https://your-server.example.com/api/inpaint',
      required: true,
    },
    {
      key: 'format',
      label: '요청 포맷',
      type: 'select',
      defaultValue: 'multipart',
      options: [
        { label: 'multipart/form-data (image + mask Blob)', value: 'multipart' },
        { label: 'application/json (base64)', value: 'json' },
      ],
    },
    {
      key: 'authHeader',
      label: 'Authorization 헤더 (선택)',
      type: 'password',
      placeholder: 'Bearer ...',
    },
  ],
  validateSettings(settings) {
    const endpoint = String(settings.endpoint ?? '').trim();
    if (!endpoint) return 'Endpoint URL을 입력하세요.';
    try {
      const parsed = new URL(endpoint);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return 'http:// 또는 https:// URL만 지원합니다.';
      }
    } catch {
      return '올바른 URL 형식이 아닙니다.';
    }
    return null;
  },
  async execute(request) {
    const endpoint = String(request.settings.endpoint ?? '').trim();
    const format = String(request.settings.format ?? 'multipart');
    const authHeader = String(request.settings.authHeader ?? '').trim();

    const headers: Record<string, string> = {};
    if (authHeader) headers.Authorization = authHeader;

    let body: BodyInit;
    if (format === 'json') {
      headers['Content-Type'] = 'application/json';
      const [imageBase64, maskBase64] = await Promise.all([
        blobToDataURL(request.imageBlob),
        blobToDataURL(request.maskBlob),
      ]);
      body = JSON.stringify({
        image: imageBase64,
        mask: maskBase64,
        prompt: request.prompt,
        negativePrompt: request.negativePrompt,
        strength: request.strength,
        mode: request.mode,
        width: request.width,
        height: request.height,
      });
    } else {
      const form = new FormData();
      form.append('image', request.imageBlob, 'image.png');
      form.append('mask', request.maskBlob, 'mask.png');
      form.append('prompt', request.prompt);
      form.append('mode', request.mode);
      form.append('width', String(request.width));
      form.append('height', String(request.height));
      if (request.negativePrompt) form.append('negativePrompt', request.negativePrompt);
      if (request.strength !== undefined) form.append('strength', String(request.strength));
      body = form;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body,
      signal: request.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new Error(`Endpoint 오류 (${res.status}): ${errText}`);
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.startsWith('image/')) {
      return {
        imageBlob: await res.blob(),
        width: request.width,
        height: request.height,
      };
    }

    const data = (await res.json()) as {
      imageBase64?: string;
      imageUrl?: string;
      image?: string;
      revisedPrompt?: string;
    };
    const b64 = data.imageBase64 ?? data.image;
    if (b64) {
      return {
        imageBlob: await base64ToBlob(b64, 'image/png'),
        width: request.width,
        height: request.height,
        revisedPrompt: data.revisedPrompt,
      };
    }
    if (data.imageUrl) {
      const imgRes = await fetch(data.imageUrl, { signal: request.signal });
      if (!imgRes.ok) throw new Error(`결과 이미지 다운로드 실패 (${imgRes.status})`);
      return {
        imageBlob: await imgRes.blob(),
        width: request.width,
        height: request.height,
        revisedPrompt: data.revisedPrompt,
      };
    }

    throw new Error('응답에서 이미지(Blob, imageBase64, imageUrl)를 찾지 못했습니다.');
  },
};
