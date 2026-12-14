import { CardInstance, CardRestrictions } from '@core-types';
import { getRestForDuration } from '../../../../selectors/cardRuntime';
import { logMatchFail } from '../matchLogger';

export function checkRestingRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.isResting === undefined) return true;

  const cardIsResting = getRestForDuration(card) > 0;
  if (r.isResting === cardIsResting) return true;

  logMatchFail(card, `isResting (expected ${r.isResting}, got ${cardIsResting})`);
  return false;
}

export function checkFrozenRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.frozen === undefined) return true;

  const isFrozen = getRestForDuration(card) > 1;
  if (r.frozen === isFrozen) return true;

  logMatchFail(card, `frozen (expected ${r.frozen}, got ${isFrozen})`);
  return false;
}

export function checkStatusRestrictions(card: CardInstance, r: CardRestrictions): boolean {
  if (!checkRestingRestriction(card, r)) return false;
  if (!checkFrozenRestriction(card, r)) return false;
  return true;
}
