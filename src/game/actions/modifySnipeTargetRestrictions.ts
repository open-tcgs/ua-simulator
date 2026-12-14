import { GameState, ModifySnipeTargetRestrictionsAction } from '@core-types';

export const modifySnipeTargetRestrictionsHandler = (
  G: GameState,
  action: ModifySnipeTargetRestrictionsAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const attackerCardIds =
    action.targetCardIds ??
    action.chosenTargets ??
    (action.target === 'choice' ? [] : [sourceCardId]);

  if (attackerCardIds.length === 0) return 0;

  G.fieldEffects.push({
    type: 'snipeTargetRestriction',
    attackerCardIds,
    restrictions: action.restrictions,
    sourceCardId,
    playerId,
    duration:
      action.duration === 'untilStartOfNextTurn'
        ? 'untilStartOfNextTurn'
        : action.duration === 'permanent'
          ? 'permanent'
          : 'turn',
  });

  return attackerCardIds.length;
};
