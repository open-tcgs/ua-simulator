import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';

export const handCountHandler: ConditionHandler<ConditionBranch<'handCount'>> = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  const field =
    condition.targetField === 'opponent'
      ? getOpponentField(G, playerId)
      : getPlayerField(G, playerId);
  const value =
    condition.value === 'opponent' ? getOpponentField(G, playerId).hand.length : condition.value;
  return compare(field.hand.length, condition.operator, value + (condition.offset ?? 0));
};
