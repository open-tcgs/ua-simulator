import type { CreateStateChangeRestrictionAction, GameState } from '@core-types';
import { findCardContainer, resolveTargetIds } from '../effectResolver/queries';

export function createStateChangeRestrictionHandler(
  G: GameState,
  action: CreateStateChangeRestrictionAction,
  sourceCardId: string,
  playerId: string,
): number;
export function createStateChangeRestrictionHandler(
  G: GameState,
  action: CreateStateChangeRestrictionAction,
  sourceCardId: string,
  playerId: string,
): number {
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  if (targetIds.length === 0) return 0;

  let created = 0;
  for (const targetCardId of targetIds) {
    const target = findCardContainer(G, targetCardId);
    if (!target) continue;

    G.fieldEffects.push({
      type: 'stateChangeRestriction',
      restrictionKind: action.restrictionKind,
      sourceCardId,
      playerId,
      targetCardId,
      targetOwner: target.playerId,
      fromState: action.fromState,
      toState: action.toState,
      duringPhases: action.duringPhases,
      duration: action.duration,
    });
    created++;
  }

  return created;
}
