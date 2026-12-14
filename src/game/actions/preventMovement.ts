import { GameState, PreventMovementAction } from '@core-types';
import { resolveTargetIds } from '../effectResolver/queries';

export function preventMovementHandler(
  G: GameState,
  action: PreventMovementAction,
  sourceCardId: string,
  playerId: string,
): number {
  const targetCardIds =
    action.targetCardIds ??
    action.chosenTargets ??
    resolveScopedTargetIds(G, action, sourceCardId, playerId);
  if (targetCardIds?.length === 0) return 0;

  G.fieldEffects.push({
    type: 'movementRestriction',
    sourceZone: action.sourceZone,
    destinationZone: action.destinationZone,
    targetPlayer: action.target === 'self' ? 'self' : 'opponent',
    targetCardIds,
    ...getMovementScope(action),
    sourceCardId,
    playerId,
    duration:
      action.duration === 'untilStartOfNextTurn'
        ? 'untilStartOfNextTurn'
        : action.duration === 'permanent'
          ? 'permanent'
          : 'turn',
  });

  return targetCardIds?.length ?? 1;
}

function getMovementScope(action: PreventMovementAction): Pick<PreventMovementAction, 'scope'> {
  return action.scope ? { scope: action.scope } : {};
}
function resolveScopedTargetIds(
  G: GameState,
  action: PreventMovementAction,
  sourceCardId: string,
  playerId: string,
): string[] | undefined {
  if (!['lastChosen', 'lastMovedCard', 'savedResult'].includes(action.target ?? '')) {
    return undefined;
  }

  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  return targetIds.length > 0 ? targetIds : [];
}
