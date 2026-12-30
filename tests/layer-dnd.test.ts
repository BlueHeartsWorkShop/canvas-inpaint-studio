import { describe, it, expect } from 'vitest';
import { computeLayerDropIndex } from '../src/studio/layer-dnd';

describe('layer-dnd', () => {
  it('should return fromIndex unchanged for invalid inputs or small totalCount', () => {
    expect(computeLayerDropIndex(1, 2, 'above', 1)).toBe(1);
    expect(computeLayerDropIndex(1, 2, 'above', 0)).toBe(1);
    expect(computeLayerDropIndex(-1, 2, 'above', 5)).toBe(-1);
    expect(computeLayerDropIndex(1, 5, 'above', 5)).toBe(1);
    expect(computeLayerDropIndex(1.5, 2, 'above', 5)).toBe(1.5);
  });

  it('should compute drop index correctly for visual position above', () => {
    // Total count = 5. Layers rendered top (4) to bottom (0).
    // Moving index 1 above index 3
    expect(computeLayerDropIndex(1, 3, 'above', 5)).toBe(3);
    // Moving index 3 visually above index 1 yields [0, 1, 3, 2, 4] -> index 2
    expect(computeLayerDropIndex(3, 1, 'above', 5)).toBe(2);
  });

  it('should compute drop index correctly for visual position below', () => {
    expect(computeLayerDropIndex(1, 3, 'below', 5)).toBe(2);
    expect(computeLayerDropIndex(3, 1, 'below', 5)).toBe(1);
  });

  it('should handle same slot no-op or boundary indices correctly', () => {
    expect(computeLayerDropIndex(2, 2, 'above', 5)).toBe(2);
    expect(computeLayerDropIndex(0, 4, 'above', 5)).toBe(4);
    expect(computeLayerDropIndex(4, 0, 'below', 5)).toBe(0);
    expect(computeLayerDropIndex(0, 1, 'above', 2)).toBe(1);
    expect(computeLayerDropIndex(1, 0, 'below', 2)).toBe(0);
    expect(computeLayerDropIndex(1, Number.NaN, 'above', 5)).toBe(1);
    expect(computeLayerDropIndex(1, 2.5, 'below', 5)).toBe(1);
  });
});
