import { describe, expect, it } from 'vitest';
import {
  CARD_WIDTH_TO_HEIGHT_RATIO,
  clampHandScrollOffset,
  getHeldHandPanScrollOffset,
  getHandContentWidth,
  getHandScrollBounds,
  getHandTileWidth,
} from './handLayout';

describe('hand layout', () => {
  it.each([96, 120, 160])(
    'preserves the 0.72:1 card ratio for a %spx tile height',
    (tileHeight) => {
      expect(getHandTileWidth(tileHeight)).toBe(tileHeight * CARD_WIDTH_TO_HEIGHT_RATIO);
    },
  );

  it('computes content width and reachable horizontal scroll bounds', () => {
    const contentWidth = getHandContentWidth({
      entryCount: 5,
      tileWidth: 72,
      gap: 8,
      paddingStart: 12,
      paddingEnd: 12,
    });

    expect(contentWidth).toBe(416);
    expect(getHandScrollBounds(contentWidth, 240)).toEqual({ min: 0, max: 176 });
  });

  it('clamps a prior offset to the nearest valid position after a hand update', () => {
    expect(clampHandScrollOffset(150, 416, 240)).toBe(150);
    expect(clampHandScrollOffset(150, 300, 240)).toBe(60);
    expect(clampHandScrollOffset(-12, 300, 240)).toBe(0);
    expect(clampHandScrollOffset(42, 180, 240)).toBe(0);
  });

  it('partially pans an overflowing held hand during horizontal scrub without following lift motion', () => {
    expect(
      getHeldHandPanScrollOffset({
        currentOffset: 92,
        pointerDelta: { x: -96, y: -6 },
        contentWidth: 573,
        viewportWidth: 390,
      }),
    ).toBeCloseTo(130.4);
    expect(
      getHeldHandPanScrollOffset({
        currentOffset: 130.4,
        pointerDelta: { x: -4, y: -30 },
        contentWidth: 573,
        viewportWidth: 390,
      }),
    ).toBeCloseTo(130.4);
  });
});
