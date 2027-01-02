import { errorFromResponse, fetchOrExplain } from '../errors';
import { fitSdSize, resizePng } from '../image-size';
import {
  base64ToBlob,
  blobToDataURL,
  type ConnectionResult,
  type InpaintProviderPlugin,
  type InpaintProviderSettings,
} from '../plugin';

export const SD_DEFAULT_URL = 'http://127.0.0.1:7860';

const baseUrlOf = (settings: InpaintProviderSettings) =>
  String(settings.baseUrl || SD_DEFAULT_URL).trim().replace(/\/+$/, '');

/** Command-line flags the user adds when starting A1111 or Forge. */
export function launchFlags(origin: string): string {
  return `--api --cors-allow-origins=${origin}`;
}

export async function testSdConnection(
  settings: InpaintProviderSettings,
  signal?: AbortSignal,
): Promise<ConnectionResult> {
  const res = await fetchOrExplain(`${baseUrlOf(settings)}/sdapi/v1/sd-models`, { signal });
  if (res.status === 404) {
    return { ok: false, message: '서버는 찾았지만 API가 꺼져 있습니다. --api 옵션을 넣고 다시 실행하세요.' };
  }
  if (!res.ok) throw await errorFromResponse(res, 'Stable Diffusion');
  const models = (await res.json()) as unknown[];
  if (!Array.isArray(models) || models.length === 0) {
    return { ok: false, message: '서버에 설치된 모델이 없습니다. 모델 파일을 먼저 넣어 주세요.' };
  }
  return { ok: true, message: `연결됐습니다. 모델 ${models.length}개를 찾았습니다.` };
}

/** AUTOMATIC1111 / Forge `img2img` inpainting. White mask pixels are repainted. */
export const sdWebUiProvider: InpaintProviderPlugin = {
  id: 'sd-webui',
  name: '내 컴퓨터 Stable Diffusion',
  description: 'AUTOMATIC1111 또는 Forge WebUI에 직접 연결합니다.',
  fields: [{ key: 'baseUrl', label: '서버 주소', type: 'url', defaultValue: SD_DEFAULT_URL }],
  validateSettings(settings) {
    return /^https?:\/\/.+/.test(baseUrlOf(settings)) ? null : '서버 주소는 http:// 또는 https:// 로 시작해야 합니다.';
  },
  async execute(request) {
    const base = baseUrlOf(request.settings);
    const size = fitSdSize(request.width, request.height);
    const [image, mask] = await Promise.all(
      [request.imageBlob, request.maskBlob].map(async (blob) =>
        blobToDataURL(await resizePng(blob, size.width, size.height)),
      ),
    );
    // Without this the GPU keeps working after the user presses stop.
    const interrupt = () => void fetch(`${base}/sdapi/v1/interrupt`, { method: 'POST' }).catch(() => {});
    request.signal?.addEventListener('abort', interrupt, { once: true });
    try {
      const res = await fetchOrExplain(`${base}/sdapi/v1/img2img`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          init_images: [image],
          mask,
          prompt: request.prompt,
          negative_prompt: request.negativePrompt ?? '',
          width: size.width,
          height: size.height,
          steps: 25,
          cfg_scale: 7,
          denoising_strength: request.strength ?? (request.mode === 'outpaint' ? 0.9 : 0.75),
          inpainting_fill: request.mode === 'outpaint' ? 2 : 1,
          inpaint_full_res: false,
          mask_blur: 4,
          save_images: false,
        }),
        signal: request.signal,
      });
      if (!res.ok) throw await errorFromResponse(res, 'Stable Diffusion');
      const json = (await res.json()) as { images?: string[] };
      const first = json.images?.[0];
      if (!first) throw new Error('Stable Diffusion 응답에 이미지가 없습니다.');
      return { imageBlob: await base64ToBlob(first, 'image/png'), width: size.width, height: size.height };
    } finally {
      request.signal?.removeEventListener('abort', interrupt);
    }
  },
};
