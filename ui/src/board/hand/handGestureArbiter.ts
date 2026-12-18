export const HAND_DRAG_ACTIVATION_DISTANCE_PX = 6;
export const HAND_SCROLL_LOCK_TOLERANCE_PX = 8;

export type HandGestureDecision = 'pending' | 'scroll' | 'drag' | 'tap';

type Point = {
  x: number;
  y: number;
};

type HandGestureInput = {
  origin: Point;
  current: Point;
  canDrag: boolean;
  released?: boolean;
};

export function arbitrateHandGesture({
  origin,
  current,
  canDrag,
  released = false,
}: HandGestureInput): HandGestureDecision {
  const horizontalDistance = Math.abs(current.x - origin.x);
  const verticalDistance = Math.abs(current.y - origin.y);

  if (horizontalDistance > HAND_SCROLL_LOCK_TOLERANCE_PX && horizontalDistance > verticalDistance) {
    return 'scroll';
  }

  if (
    canDrag &&
    verticalDistance > HAND_DRAG_ACTIVATION_DISTANCE_PX &&
    verticalDistance >= horizontalDistance
  ) {
    return 'drag';
  }

  return released ? 'tap' : 'pending';
}
