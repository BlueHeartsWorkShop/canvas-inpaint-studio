import type { InpaintProviderPlugin } from '../plugin';

function loadBlobAsImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('이미지 디코딩에 실패했습니다.'));
    };
    img.src = url;
  });
}

function hashHue(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 360;
  }
  return Math.abs(hash);
}

/**
 * Offline simulator plugin so users can test the full mask -> bundle -> provider -> layer
 * workflow without configuring an API key.
 */
export const localDemoProvider: InpaintProviderPlugin = {
  id: 'local-demo',
  name: 'Local Demo Simulator',
  description: 'API 키 없이 마스크 영역에 그라디언트 인페인팅 결과를 합성해 파이프라인을 즉시 테스트합니다.',
  fields: [
    {
      key: 'latencyMs',
      label: '시뮬레이션 지연 (ms)',
      type: 'number',
      defaultValue: 350,
    },
  ],
  validateSettings() {
    return null;
  },
  async execute(request) {
    const latency = Math.max(0, Math.min(3000, Number(request.settings.latencyMs ?? 350)));
    if (latency > 0) {
      await new Promise<void>((resolve, reject) => {
        if (request.signal?.aborted) {
          reject(new DOMException('Aborted', 'AbortError'));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(new DOMException('Aborted', 'AbortError'));
        };
        const timer = setTimeout(() => {
          request.signal?.removeEventListener('abort', onAbort);
          resolve();
        }, latency);
        request.signal?.addEventListener('abort', onAbort, { once: true });
      });
    }

    if (typeof document === 'undefined' || typeof URL.createObjectURL !== 'function') {
      return {
        imageBlob: request.imageBlob,
        width: request.width,
        height: request.height,
        revisedPrompt: `[demo] ${request.prompt}`,
      };
    }

    const [baseImg, maskImg] = await Promise.all([loadBlobAsImage(request.imageBlob), loadBlobAsImage(request.maskBlob)]);
    const w = request.width;
    const h = request.height;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D context unavailable');
    ctx.drawImage(baseImg, 0, 0, w, h);

    // Paint generated gradient into an offscreen mask canvas
    const patch = document.createElement('canvas');
    patch.width = w;
    patch.height = h;
    const pctx = patch.getContext('2d');
    if (!pctx) throw new Error('2D context unavailable');

    const hue = hashHue(request.prompt || 'inpaint');
    const grad = pctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `hsl(${hue}, 78%, 58%)`);
    grad.addColorStop(1, `hsl(${(hue + 55) % 360}, 72%, 44%)`);
    pctx.fillStyle = grad;
    pctx.fillRect(0, 0, w, h);

    const maskCanvas = document.createElement('canvas');
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mctx = maskCanvas.getContext('2d');
    if (!mctx) throw new Error('2D context unavailable');
    mctx.drawImage(maskImg, 0, 0, w, h);
    const mdata = mctx.getImageData(0, 0, w, h);
    for (let i = 0; i < mdata.data.length; i += 4) {
      const lum = mdata.data[i] ?? 0;
      mdata.data[i + 3] = lum;
    }
    mctx.putImageData(mdata, 0, 0);

    pctx.globalCompositeOperation = 'destination-in';
    pctx.drawImage(maskCanvas, 0, 0);

    ctx.drawImage(patch, 0, 0);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
    });

    return {
      imageBlob: blob,
      width: w,
      height: h,
      revisedPrompt: `[demo] ${request.prompt || 'gradient fill'}`,
      metadata: { simulated: true },
    };
  },
};
