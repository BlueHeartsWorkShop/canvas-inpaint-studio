const OPENAI_MIN_PIXELS = 655_360;
const OPENAI_MAX_SIDE = 2048;

const snap = (value: number, step: number) => Math.max(step, Math.round(value / step) * step);

/** OpenAI custom sizes: multiples of 16, at least 655,360 px, aspect within 1:3..3:1. */
export function fitOpenAISize(width: number, height: number): { width: number; height: number } {
  const ratio = width / height;
  if (ratio > 3 || ratio < 1 / 3) {
    throw new Error('OpenAI는 가로세로 비율이 3:1을 넘는 이미지를 처리하지 못합니다. 자르거나 확장 폭을 줄이세요.');
  }
  const up = Math.max(1, Math.sqrt(OPENAI_MIN_PIXELS / (width * height)));
  const scale = Math.min(up, OPENAI_MAX_SIDE / Math.max(width, height));
  let w = snap(width * scale, 16);
  let h = snap(height * scale, 16);
  while (w * h < OPENAI_MIN_PIXELS) {
    if (w / h <= ratio) w += 16;
    else h += 16;
  }
  return { width: w, height: h };
}

/** Stable Diffusion wants multiples of 8 and struggles far above 1024px. */
export function fitSdSize(width: number, height: number, maxSide = 1024): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: snap(width * scale, 8), height: snap(height * scale, 8) };
}

/** Resamples a PNG blob. Returns the input unchanged outside a real browser. */
export async function resizePng(blob: Blob, width: number, height: number): Promise<Blob> {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return blob;
  const bitmap = await createImageBitmap(blob);
  try {
    if (bitmap.width === width && bitmap.height === height) return blob;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return blob;
    ctx.drawImage(bitmap, 0, 0, width, height);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((out) => (out ? resolve(out) : reject(new Error('이미지 크기 변환에 실패했습니다.'))), 'image/png');
    });
  } finally {
    bitmap.close();
  }
}
