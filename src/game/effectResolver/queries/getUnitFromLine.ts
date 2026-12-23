import type { Field } from '../../../types/gameState/field';
import { cardAccess } from './cardAccess';
export function getUnitFromLine(index: number, line: 'frontLine' | 'energyLine', field: Field) {
  return cardAccess.getFieldCards(field, line)[index];
}
