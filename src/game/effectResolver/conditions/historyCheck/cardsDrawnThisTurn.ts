import { compare } from '../../compare';
import { getCardsDrawnThisTurn } from '../../queries/getCardsDrawnThisTurn';
import type { ConditionHandler } from '../types';

export const cardsDrawnThisTurnHandler: ConditionHandler = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  if (condition.type !== 'historyCheck') return false;

  const count = getCardsDrawnThisTurn(G, playerId, condition.targetField);
  return compare(count, condition.operator ?? '>=', condition.count ?? 1);
};
