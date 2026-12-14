import { compare } from '../compare';
import { getPlayerAttackCount } from '../queries/getPlayerAttackCount';
import { ConditionHandler } from './types';

export const attackCountHandler: ConditionHandler = (G, condition, sourceCardId, playerId) => {
  if (condition.type !== 'attackCount') return false;
  const { targetField, operator, value } = condition;
  if (!targetField) return compare(G.turnHistory.attackCount[sourceCardId] ?? 0, operator, value);

  const ownCount = getPlayerAttackCount(G.turnHistory, playerId);
  if (targetField === 'self') return compare(ownCount, operator, value);

  const opponentId = playerId === G.playerId ? G.playerTwoId : G.playerId;
  const opponentCount = opponentId ? getPlayerAttackCount(G.turnHistory, opponentId) : 0;
  return compare(
    targetField === 'opponent' ? opponentCount : ownCount + opponentCount,
    operator,
    value,
  );
};
