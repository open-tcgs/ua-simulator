import type { Field } from '../../../types/gameState/field';
import { getFieldCards } from './cardAccess';
export function getUnitFromLine(index: number, line: 'frontLine' | 'energyLine', field: Field) {
  return getFieldCards(field, line)[index];
}
