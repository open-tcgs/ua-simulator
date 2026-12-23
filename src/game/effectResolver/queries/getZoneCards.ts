import type { CardInstance } from '../../../types/card/publicTypes';
import type { Field } from '../../../types/gameState/field';
import { cardAccess, isFieldZone } from './cardAccess';

/** Compatibility accessor for callers that require the live zone array. */
export function getZoneCards(field: Field, zone: string): CardInstance[] {
  return isFieldZone(zone) ? cardAccess.getFieldCards(field, zone) : [];
}
