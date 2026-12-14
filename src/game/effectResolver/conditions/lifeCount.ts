import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';

export const lifeCountHandler: ConditionHandler<ConditionBranch<'lifeCount'>> = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  const field =
    condition.targetField === 'opponent'
      ? getOpponentField(G, playerId)
      : getPlayerField(G, playerId);
  return compare(field.life.length, condition.operator, condition.value);
};
