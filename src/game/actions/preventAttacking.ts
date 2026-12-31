import { optionalCardDefinition } from '../selectors/cardDefinitionResolver';
import { GameState, PreventAttackingAction } from '@core-types';
import { getTargetOwnerCombatRestrictions } from './targetOwnerCombatRestriction';
import { findCardById } from '../effectResolver/queries/findCardById';
import { resolveTargetIds } from '../effectResolver/queries';

function resolvePreventAttackingTargetIds(
  G: GameState,
  action: PreventAttackingAction,
  sourceCardId: string,
  playerId: string,
): string[] | undefined {
  const explicitTargetIds = action.targetCardIds ?? action.chosenTargets;
  if (explicitTargetIds) return explicitTargetIds;
  if (!action.target) return undefined;
  return resolveTargetIds(G, action, sourceCardId, playerId);
}

export const preventAttackingHandler = (
  G: GameState,
  action: PreventAttackingAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const targetCardIds = resolvePreventAttackingTargetIds(G, action, sourceCardId, playerId);

  const targets =
    action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
      ? getTargetOwnerCombatRestrictions(G, targetCardIds)
      : [{ targetCardIds }];
  const sourceAffinities = optionalCardDefinition(findCardById(G, sourceCardId))?.affinities;
  for (const target of targets)
    G.fieldEffects.push({
      type: 'attackingRestriction',
      ...target,
      sourceAffinities,
      playerAttackLimit: action.playerAttackLimit,
      restrictions: action.restrictions,
      sourceCardId,
      playerId,
      duration:
        action.duration === 'untilStartOfNextTurn' ||
        action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
          ? action.duration
          : action.duration === 'permanent'
            ? 'permanent'
            : 'turn',
    });

  return action.duration === 'untilEndOfTargetOwnersNextAttackPhase'
    ? targets.length
    : (targetCardIds?.length ?? 1);
};
