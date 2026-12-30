import { describe, expect, it, vi } from 'vitest';
import { canvasToBlob, renderComparisonCanvas } from '../src/studio/compare-export';

function mockCanvasContext() {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    shadowColor: '',
    shadowBlur: 0,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: vi.fn(() => calls.push({ method: 'save', args: [] })),
    restore: vi.fn(() => calls.push({ method: 'restore', args: [] })),
    beginPath: vi.fn(() => calls.push({ method: 'beginPath', args: [] })),
    rect: vi.fn((...args: unknown[]) => calls.push({ method: 'rect', args })),
    roundRect: vi.fn((...args: unknown[]) => calls.push({ method: 'roundRect', args })),
    clip: vi.fn(() => calls.push({ method: 'clip', args: [] })),
    fill: vi.fn(() => calls.push({ method: 'fill', args: [] })),
    stroke: vi.fn(() => calls.push({ method: 'stroke', args: [] })),
    fillRect: vi.fn((...args: unknown[]) => calls.push({ method: 'fillRect', args })),
    moveTo: vi.fn((...args: unknown[]) => calls.push({ method: 'moveTo', args })),
    lineTo: vi.fn((...args: unknown[]) => calls.push({ method: 'lineTo', args })),
    drawImage: vi.fn((...args: unknown[]) => calls.push({ method: 'drawImage', args })),
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
    fillText: vi.fn((...args: unknown[]) => calls.push({ method: 'fillText', args })),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('compare-export', () => {
  it('rejects non-positive or non-finite dimensions', () => {
    const src = {} as CanvasImageSource;
    expect(() => renderComparisonCanvas(src, src, 0, 100, { layout: 'split' })).toThrow();
    expect(() => renderComparisonCanvas(src, src, 100, -1, { layout: 'split' })).toThrow();
    expect(() => renderComparisonCanvas(src, src, Number.NaN, 100, { layout: 'side-by-side' })).toThrow();
  });

  it('renders split layout with clipped regions and clamped splitRatio', () => {
    const { ctx } = mockCanvasContext();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const src = {} as CanvasImageSource;

    const canvas = renderComparisonCanvas(src, src, 400, 300, {
      layout: 'split',
      splitRatio: 0.25,
    });
    expect(canvas.width).toBe(400);
    expect(canvas.height).toBe(300);
    expect(ctx.clip).toHaveBeenCalledTimes(2);
    expect(ctx.drawImage).toHaveBeenCalledWith(src, 0, 0, 400, 300);
    expect(ctx.moveTo).toHaveBeenCalledWith(100, 0);
    expect(ctx.lineTo).toHaveBeenCalledWith(100, 300);
    spy.mockRestore();
  });

  it('renders side-by-side layout and downscales oversized canvases', () => {
    const { ctx } = mockCanvasContext();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const src = {} as CanvasImageSource;

    const normal = renderComparisonCanvas(src, src, 200, 100, {
      layout: 'side-by-side',
      gap: 12,
    });
    expect(normal.width).toBe(412);
    expect(normal.height).toBe(100);

    const huge = renderComparisonCanvas(src, src, 8192, 4096, {
      layout: 'side-by-side',
      gap: 9999,
    });
    expect(huge.width).toBeLessThanOrEqual(8192);
    expect(huge.height).toBeLessThanOrEqual(8192);
    spy.mockRestore();
  });

  it('omits badges on tiny canvases', () => {
    const { ctx } = mockCanvasContext();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx);
    const src = {} as CanvasImageSource;

    renderComparisonCanvas(src, src, 80, 40, { layout: 'split' });
    expect(ctx.fillText).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('rejects canvasToBlob when toBlob returns null', async () => {
    const canvas = document.createElement('canvas');
    vi.spyOn(canvas, 'toBlob').mockImplementation((cb) => cb(null));
    await expect(canvasToBlob(canvas, 'image/png')).rejects.toThrow();
  });
});
