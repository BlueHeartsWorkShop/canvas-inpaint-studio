export type LayerDropPosition = 'above' | 'below';

export function computeLayerDropIndex(
  fromIndex: number,
  targetIndex: number,
  visualPosition: LayerDropPosition,
  totalCount: number,
): number {
  if (
    totalCount <= 1 ||
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(targetIndex) ||
    fromIndex < 0 ||
    fromIndex >= totalCount ||
    targetIndex < 0 ||
    targetIndex >= totalCount
  ) {
    return fromIndex;
  }

  const raw = visualPosition === 'above' ? targetIndex + 1 : targetIndex;
  const toIndex = fromIndex < raw ? raw - 1 : raw;
  return Math.max(0, Math.min(totalCount - 1, toIndex));
}
