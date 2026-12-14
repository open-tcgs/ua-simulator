import { GameState, GrantTargetingProtectionAction } from '@core-types';
import { resolveTargetIds } from '../effectResolver/queries';

export const grantTargetingProtectionHandler = (
  G: GameState,
  action: GrantTargetingProtectionAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
): number => {
  if (action.scope === 'playerField' && action.restrictions) {
    G.fieldEffects.push({
      type: 'targetingProtection',
      scope: 'playerField',
      targetRestrictions: action.restrictions,
      protection: action.protections,
      sourceCardId,
      playerId,
      duration: action.duration === 'untilStartOfNextTurn' ? action.duration : 'turn',
    });
    return 1;
  }

  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);

  targetIds.forEach((targetId) => {
    G.fieldEffects.push({
      type: 'targetingProtection',
      targetRestrictions: { cardId: [targetId] },
      protection: action.protections,
      sourceCardId,
      playerId,
      duration:
        action.duration === 'untilStartOfNextTurn'
          ? 'untilStartOfNextTurn'
          : action.duration === 'turn'
            ? 'turn'
            : 'permanent',
    });
  });

  return targetIds.length;
};
