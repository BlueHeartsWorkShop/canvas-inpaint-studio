export interface ComparisonExportOptions {
  layout: 'split' | 'side-by-side';
  splitRatio?: number;
  gap?: number;
}

const MAX_EXPORT_CANVAS_EDGE = 8192;
const MAX_GAP_PX = 256;

function drawPillBadge(
  ctx: CanvasRenderingContext2D,
  label: string,
  x: number,
  y: number,
  alignRight: boolean,
  scale: number,
): void {
  const fontSize = Math.max(9, Math.round(12 * scale));
  const padX = Math.max(5, Math.round(10 * scale));
  const pillH = Math.max(18, Math.round(24 * scale));
  const radius = pillH / 2;

  ctx.save();
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const textW = ctx.measureText(label).width;
  const pillW = textW + padX * 2;
  const bx = alignRight ? x - pillW : x;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(bx, y, pillW, pillH, radius);
  } else {
    ctx.rect(bx, y, pillW, pillH);
  }
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + pillW / 2, y + pillH / 2);
  ctx.restore();
}

export function renderComparisonCanvas(
  beforeSource: CanvasImageSource,
  afterSource: CanvasImageSource,
  width: number,
  height: number,
  options: ComparisonExportOptions,
): HTMLCanvasElement {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
    throw new Error('비교 이미지의 너비와 높이는 양의 유한한 숫자여야 합니다.');
  }

  let w = Math.max(1, Math.round(width));
  let h = Math.max(1, Math.round(height));
  let gap = Math.max(0, Math.min(MAX_GAP_PX, Math.round(options.gap ?? 12)));

  // Scale down proportionally if the output canvas exceeds safe browser limits
  const rawCanvasW = options.layout === 'split' ? w : w * 2 + gap;
  const rawCanvasH = h;
  const maxEdge = Math.max(rawCanvasW, rawCanvasH);
  if (maxEdge > MAX_EXPORT_CANVAS_EDGE) {
    const downscale = MAX_EXPORT_CANVAS_EDGE / maxEdge;
    w = Math.max(1, Math.floor(w * downscale));
    h = Math.max(1, Math.floor(h * downscale));
    gap = Math.max(0, Math.floor(gap * downscale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = options.layout === 'split' ? w : w * 2 + gap;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D 캔버스 컨텍스트를 생성할 수 없습니다.');
  }

  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const showBadges = w >= 140 && h >= 48;
  const badgeScale = Math.min(1, w / 320);
  const badgeMargin = Math.max(6, Math.round(12 * badgeScale));

  if (options.layout === 'split') {
    const ratio = Number.isFinite(options.splitRatio) ? (options.splitRatio as number) : 0.5;
    const splitX = Math.max(0, Math.min(w, Math.round(w * ratio)));

    // Left region: clipped Before
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, splitX, h);
    ctx.clip();
    ctx.drawImage(beforeSource, 0, 0, w, h);
    ctx.restore();

    // Right region: clipped After
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, w - splitX, h);
    ctx.clip();
    ctx.drawImage(afterSource, 0, 0, w, h);
    ctx.restore();

    // Crisp vertical divider
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(splitX, 0);
    ctx.lineTo(splitX, h);
    ctx.stroke();
    ctx.restore();

    if (showBadges) {
      drawPillBadge(ctx, 'Before', badgeMargin, badgeMargin, false, badgeScale);
      drawPillBadge(ctx, 'After', w - badgeMargin, badgeMargin, true, badgeScale);
    }
  } else {
    ctx.drawImage(beforeSource, 0, 0, w, h);
    ctx.drawImage(afterSource, w + gap, 0, w, h);
    if (showBadges) {
      drawPillBadge(ctx, 'Before', badgeMargin, badgeMargin, false, badgeScale);
      drawPillBadge(ctx, 'After', w + gap + badgeMargin, badgeMargin, false, badgeScale);
    }
  }

  return canvas;
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/webp',
  quality = 0.92,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('이미지 Blob 변환에 실패했습니다.'));
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}
