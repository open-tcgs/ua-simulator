import type { CardInstance } from '../../../types/card/publicTypes';
import type { Field } from '../../../types/gameState/field';
import { getFieldCards, isFieldZone } from './cardAccess';

/** Compatibility accessor for callers that require the live zone array. */
export function getZoneCards(field: Field, zone: string): CardInstance[] {
  return isFieldZone(zone) ? getFieldCards(field, zone) : [];
}
