import { optionalCardDefinition } from '../selectors/cardDefinitionResolver';
import { GameState, PreventBlockingAction } from '@core-types';
import { getTargetOwnerCombatRestrictions } from './targetOwnerCombatRestriction';
import { findCardById } from '../effectResolver/queries/findCardById';
import { resolveTargetIds } from '../effectResolver/queries';

function getBlockingTargetCardIds(
  G: GameState,
  action: PreventBlockingAction,
  sourceCardId: string,
  playerId: string,
): string[] | undefined {
  const explicitTargets = action.targetCardIds ?? action.chosenTargets;
  if (explicitTargets) return explicitTargets;
  if (!action.target) return undefined;
  return resolveTargetIds(G, action, sourceCardId, playerId);
}

function getPreventBlockingDuration(action: PreventBlockingAction) {
  if (action.duration === 'untilEndOfTargetOwnersNextAttackPhase') return action.duration;
  if (action.duration === 'untilStartOfNextTurn') return 'untilStartOfNextTurn';
  if (action.duration === 'permanent') return 'permanent';
  return 'turn';
}

function shouldSkipBlockingRestriction(
  action: PreventBlockingAction,
  targetCardIds: string[] | undefined,
): boolean {
  if (targetCardIds?.length === 0) return true;
  return !!action.blockingScope && targetCardIds === undefined;
}

export const preventBlockingHandler = (
  G: GameState,
  action: PreventBlockingAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const targetCardIds = getBlockingTargetCardIds(G, action, sourceCardId, playerId);
  if (shouldSkipBlockingRestriction(action, targetCardIds)) return 0;

  const targets =
    action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
      ? getTargetOwnerCombatRestrictions(G, targetCardIds)
      : [{ targetCardIds }];
  const sourceAffinities = optionalCardDefinition(findCardById(G, sourceCardId))?.affinities;
  for (const target of targets)
    G.fieldEffects.push({
      type: 'blockingRestriction',
      ...target,
      sourceAffinities,
      restrictions: action.restrictions,
      sourceCardId,
      playerId,
      duration: getPreventBlockingDuration(action),
      blockingScope: action.blockingScope,
      attackerRestrictions: action.attackerRestrictions,
    });

  return action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
    ? targets.length
    : (targetCardIds?.length ?? 1);
};
