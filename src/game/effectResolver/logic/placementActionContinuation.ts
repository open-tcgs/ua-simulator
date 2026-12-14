import type { EffectAction, GameState } from '@core-types';
import type { PendingPlacementActionContinuation } from '../../../types/gameState/resolution/pendingPlayCard';
import type { ResolutionResult } from '../types';

/** Capture ownership before an action can suspend. Never infer ownership at completion. */
export function capturePlacementAction(
  G: GameState,
  actionType: EffectAction['type'],
): PendingPlacementActionContinuation | undefined {
  const active = G.activeResolution;
  if (!active || active.actionIndex === undefined || !active.sourceCardId || !active.playerId)
    return;
  if (active.ability?.actions[active.actionIndex]?.type !== actionType) return;
  return {
    actionIndex: active.actionIndex,
    abilityId: active.ability.id,
    sourceCardId: active.sourceCardId,
    resolverPlayerId: active.playerId,
  };
}

export function matchesPlacementAction(
  G: GameState,
  owner: PendingPlacementActionContinuation,
): boolean {
  const active = G.activeResolution;
  return (
    !!active &&
    active.actionIndex === owner.actionIndex &&
    active.sourceCardId === owner.sourceCardId &&
    active.playerId === owner.resolverPlayerId &&
    active.ability?.id === owner.abilityId
  );
}

/** Only the exact interrupted placement may take ownership of its action. */
export function bindInterruptedPlacement(
  G: GameState,
  owner: PendingPlacementActionContinuation | undefined,
  cardId: string,
  result: number | ResolutionResult | void,
): boolean {
  if (!result || typeof result !== 'object' || result.status !== 'WAITING_FOR_INPUT') return false;
  if (result.stage !== 'pickFieldReplacement' || G.pendingPlayCard?.cardId !== cardId) return false;
  if (owner && !matchesPlacementAction(G, owner)) return false;
  if (owner) {
    G.pendingPlayCard.actionContinuation = owner;
    setPendingPlacementResult(G, 0);
  }
  return true;
}

export function setPendingPlacementResult(G: GameState, count: number): void {
  if (G.activeResolution) G.activeResolution.lastActionResultCount = count;
}
