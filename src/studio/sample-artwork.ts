export function createSampleArtworkDataUrl(width = 768, height = 512): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  // Sky gradient
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#0f172a');
  sky.addColorStop(0.55, '#1d4ed8');
  sky.addColorStop(1, '#f97316');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Soft sun disk (great target for Magic Wand!)
  ctx.fillStyle = '#fef08a';
  ctx.beginPath();
  ctx.arc(width * 0.72, height * 0.34, 62, 0, Math.PI * 2);
  ctx.fill();

  // Layered geometric mountains
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.68);
  ctx.lineTo(width * 0.24, height * 0.44);
  ctx.lineTo(width * 0.48, height * 0.66);
  ctx.lineTo(width * 0.74, height * 0.48);
  ctx.lineTo(width, height * 0.64);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Foreground hill
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(0, height);
  ctx.lineTo(0, height * 0.78);
  ctx.quadraticCurveTo(width * 0.35, height * 0.68, width * 0.65, height * 0.8);
  ctx.quadraticCurveTo(width * 0.86, height * 0.88, width, height * 0.72);
  ctx.lineTo(width, height);
  ctx.closePath();
  ctx.fill();

  // Crisp studio color cards for Magic Wand & Brush testing
  const swatches = ['#38bdf8', '#a855f7', '#fb7185', '#34d399'];
  swatches.forEach((color, idx) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(42 + idx * 54, 42, 42, 42, 8);
    ctx.fill();
  });

  return canvas.toDataURL('image/png');
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src.slice(0, 64)}`));
    img.src = src;
  });
}
