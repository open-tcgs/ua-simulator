export const CARD_WIDTH_TO_HEIGHT_RATIO = 0.72;

export type HandContentWidthInput = {
  entryCount: number;
  tileWidth: number;
  gap: number;
  paddingStart?: number;
  paddingEnd?: number;
};

export function getHandTileWidth(tileHeight: number): number {
  return tileHeight * CARD_WIDTH_TO_HEIGHT_RATIO;
}

export function getHandContentWidth({
  entryCount,
  tileWidth,
  gap,
  paddingStart = 0,
  paddingEnd = 0,
}: HandContentWidthInput): number {
  const safeEntryCount = Math.max(0, entryCount);
  const entriesWidth = safeEntryCount * tileWidth;
  const gapsWidth = Math.max(0, safeEntryCount - 1) * gap;
  return paddingStart + entriesWidth + gapsWidth + paddingEnd;
}

export function getHandScrollBounds(
  contentWidth: number,
  viewportWidth: number,
): { min: 0; max: number } {
  return {
    min: 0,
    max: Math.max(0, contentWidth - viewportWidth),
  };
}

export function clampHandScrollOffset(
  offset: number,
  contentWidth: number,
  viewportWidth: number,
): number {
  const { min, max } = getHandScrollBounds(contentWidth, viewportWidth);
  return Math.min(max, Math.max(min, offset));
}

const HELD_HAND_PAN_SCROLL_RATIO = 0.4;

export type HeldHandPanScrollInput = {
  currentOffset: number;
  pointerDelta: { x: number; y: number };
  contentWidth: number;
  viewportWidth: number;
};

export function getHeldHandPanScrollOffset({
  currentOffset,
  pointerDelta,
  contentWidth,
  viewportWidth,
}: HeldHandPanScrollInput): number {
  if (Math.abs(pointerDelta.x) <= Math.abs(pointerDelta.y)) return currentOffset;

  return clampHandScrollOffset(
    currentOffset - pointerDelta.x * HELD_HAND_PAN_SCROLL_RATIO,
    contentWidth,
    viewportWidth,
  );
}
