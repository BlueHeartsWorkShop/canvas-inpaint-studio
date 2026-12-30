import { describe, it, expect } from 'vitest';
import {
  featherAlphaMask,
  applyAlphaMaskToRgba,
} from '../src/studio/mask-composite';

describe('mask-composite', () => {
  it('featherAlphaMask: radiusPx=0 returns equal copy (not same reference)', () => {
    const alpha = new Uint8Array([0, 128, 255, 64]);
    const feathered = featherAlphaMask(alpha, 2, 2, 0);
    expect(feathered).not.toBe(alpha);
    expect(Array.from(feathered)).toEqual(Array.from(alpha));
  });

  it('featherAlphaMask: radiusPx=4 on centered square keeps exterior 0, interior 255, intermediate values smooth', () => {
    const width = 48;
    const height = 48;
    const alpha = new Uint8Array(width * height);
    for (let y = 12; y < 36; y++) {
      for (let x = 12; x < 36; x++) {
        alpha[y * width + x] = 255;
      }
    }

    const feathered = featherAlphaMask(alpha, width, height, 4);
    expect(feathered.length).toBe(width * height);

    // Far exterior corner (0,0) should remain 0
    expect(feathered[0]).toBe(0);

    // Center interior (24,24) is 12px from edges (> 2 * radius 4 = 8px), so it stays 255
    expect(feathered[24 * width + 24]).toBe(255);

    // Border transition should be smooth (0 < v < 255) and within bounds
    let hasIntermediate = false;
    for (let i = 0; i < feathered.length; i++) {
      const v = feathered[i]!;
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(255);
      if (v > 0 && v < 255) {
        hasIntermediate = true;
      }
    }
    expect(hasIntermediate).toBe(true);
  });

  it('applyAlphaMaskToRgba: correctly scales alpha channel without touching RGB', () => {
    const rgba = new Uint8ClampedArray([
      100, 150, 200, 200,
      50, 100, 150, 100,
      10, 20, 30, 180,
    ]);
    const mask = new Uint8Array([0, 128, 255]);

    applyAlphaMaskToRgba(rgba, mask);

    // Pixel 0: alpha 200 * 0 / 255 = 0
    expect(rgba[0]).toBe(100);
    expect(rgba[1]).toBe(150);
    expect(rgba[2]).toBe(200);
    expect(rgba[3]).toBe(0);

    // Pixel 1: alpha 100 * 128 / 255 = round(50.196) = 50
    expect(rgba[4]).toBe(50);
    expect(rgba[5]).toBe(100);
    expect(rgba[6]).toBe(150);
    expect(rgba[7]).toBe(50);

    // Pixel 2: alpha 180 * 255 / 255 = 180
    expect(rgba[8]).toBe(10);
    expect(rgba[9]).toBe(20);
    expect(rgba[10]).toBe(30);
    expect(rgba[11]).toBe(180);
  });
});
