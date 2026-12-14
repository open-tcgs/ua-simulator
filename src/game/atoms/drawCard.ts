import type { Field } from '../../types/gameState/field';
import { transferDeckDraw } from '../movement/piles';

export function drawCard(field: Field, number: number = 1) {
  return transferDeckDraw(field, { destination: 'hand', requestedCount: number }).count;
}

export function drawCardToLife(field: Field, number: number = 1) {
  return transferDeckDraw(field, { destination: 'life', requestedCount: number }).count;
}
