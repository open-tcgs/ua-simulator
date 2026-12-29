import { buildAbilityMoveCause } from '../../actions/zoneChangeCause';
import type { SavedPlacement } from '../../../types/gameState/resolution/pendingPlayCard';
import type { GameState } from '@core-types';
import type {
  PlacementOwner,
  SuspendedMovement,
} from '../../../types/gameState/resolution/activeResolution';

export function placementSuspension(
  G: GameState,
  pending: SavedPlacement | undefined = G.pendingPlayCard,
): PlacementOwner | SuspendedMovement | undefined {
  const active = G.activeResolution;
  if (active?.suspendedPlacement) return active.suspendedPlacement;
  if (!pending) return;
  const saved = pending.fieldPlacementContinuation ?? pending.actionContinuation;
  if (!saved) return;
  const actionType = active?.ability?.actions[saved.actionIndex]?.type;
  return { actionType, ...saved };
}

export function placementCause(G: GameState, pending: SavedPlacement) {
  if (pending.zoneChangeCause) return pending.zoneChangeCause;
  const saved = pending.fieldPlacementContinuation;
  if (!saved || G.activeResolution?.suspendedPlacement) return;
  return saved.movementCause ?? legacyBatchCause(G, saved);
}

function legacyBatchCause(
  G: GameState,
  saved: NonNullable<SavedPlacement['fieldPlacementContinuation']>,
) {
  const active = G.activeResolution;
  if (!saved.movementBatchId || active?.ability?.actions[saved.actionIndex]?.type !== 'moveToZone')
    return;
  return buildAbilityMoveCause(
    saved.requestedDestination,
    saved.sourceCardId,
    saved.movementBatchId,
    {
      resolvingPlayerId: saved.resolverPlayerId,
      sourceAbilityId: saved.sourceAbilityId,
      sourceTiming: active.ability.timing,
      triggerContext: active.context,
    },
  );
}

export function isSavedMovement(pending: SavedPlacement | undefined): boolean {
  return !!pending?.fieldPlacementContinuation;
}

// A second overflow can replace the old pending card before its action finishes.
export function carryPlacementOwner(G: GameState, previous: SavedPlacement | undefined): void {
  if (!previous?.actionContinuation || !G.activeResolution) return;
  G.activeResolution.suspendedPlacement = placementSuspension(G, previous);
}
