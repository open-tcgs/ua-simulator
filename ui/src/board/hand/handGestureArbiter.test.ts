import { describe, expect, it } from 'vitest';
import {
  HAND_DRAG_ACTIVATION_DISTANCE_PX,
  HAND_SCROLL_LOCK_TOLERANCE_PX,
  arbitrateHandGesture,
} from './handGestureArbiter';

const origin = { x: 20, y: 20 };

describe('hand gesture arbitration', () => {
  it('keeps sub-threshold movement pending and resolves its release as a tap', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: {
          x: origin.x + HAND_SCROLL_LOCK_TOLERANCE_PX,
          y: origin.y + HAND_DRAG_ACTIVATION_DISTANCE_PX,
        },
        canDrag: true,
      }),
    ).toBe('pending');

    expect(
      arbitrateHandGesture({
        origin,
        current: { x: 23, y: 22 },
        canDrag: true,
        released: true,
      }),
    ).toBe('tap');
  });

  it('locks horizontal movement to scrolling before drag activation', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: { x: origin.x + HAND_SCROLL_LOCK_TOLERANCE_PX + 1, y: origin.y + 2 },
        canDrag: true,
      }),
    ).toBe('scroll');
  });

  it('locks eligible vertical movement to dragging', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: { x: origin.x + 2, y: origin.y - HAND_DRAG_ACTIVATION_DISTANCE_PX - 1 },
        canDrag: true,
      }),
    ).toBe('drag');
  });

  it('keeps a vertical-major diagonal gesture available for dragging', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: {
          x: origin.x + HAND_SCROLL_LOCK_TOLERANCE_PX + 1,
          y: origin.y + HAND_SCROLL_LOCK_TOLERANCE_PX + 2,
        },
        canDrag: true,
      }),
    ).toBe('drag');
  });

  it('does not start a vertical drag for an ineligible entry', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: { x: origin.x + 2, y: origin.y - HAND_DRAG_ACTIVATION_DISTANCE_PX - 1 },
        canDrag: false,
      }),
    ).toBe('pending');
  });

  it('gives a horizontal-major gesture priority over drag', () => {
    expect(
      arbitrateHandGesture({
        origin,
        current: {
          x: origin.x + HAND_SCROLL_LOCK_TOLERANCE_PX + 1,
          y: origin.y + HAND_DRAG_ACTIVATION_DISTANCE_PX + 1,
        },
        canDrag: true,
      }),
    ).toBe('scroll');
  });
});
