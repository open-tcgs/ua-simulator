import type { ConditionBranch, ConditionHandler } from '../types';

export const lostBattleThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const { playerId: first, playerTwoId: second } = G;
  if (playerId !== first && playerId !== second) return false;
  const opponentId = playerId === first ? second : first;
  const excludedId = condition.restrictions?.excludeSource ? sourceCardId : undefined;

  // Battle events name the attacking player. The blocker or Snipe target is on the other side.
  return G.turnHistory.events.some((event) => {
    if (event.type !== 'battleResolved' || !event.blockerId) return false;
    if (event.result === 'loss') {
      return event.playerId === playerId && event.attackerId !== excludedId;
    }
    return (
      event.result === 'win' && event.playerId === opponentId && event.blockerId !== excludedId
    );
  });
};
