import type { GameState } from '../../types/gameState/state';
import type { SavedPlacement } from '../../types/gameState/resolution/pendingPlayCard';
import type {
  PlacementOwner,
  SuspendedMovement,
} from '../../types/gameState/resolution/activeResolution';
import { validPlacementSuspension } from '../effectResolver/logic/placementActionContinuation';

function withoutContinuation(saved: SavedPlacement) {
  const pending = { ...saved };
  delete pending.actionContinuation;
  delete pending.fieldPlacementContinuation;
  return pending;
}

// The old engine reads the cursor from the pending card. Move it there only
// in the storage copy so either reader can finish it without a second owner.
export function encodePlacementForSave(G: GameState): GameState {
  const active = G.activeResolution;
  if (!active?.suspendedPlacement) return G;
  const { suspendedPlacement: owner, ...resolution } = active;
  if (!G.pendingPlayCard || !validPlacementSuspension(G, owner))
    throw new Error('Cannot save a placement with an invalid owner or movement cause');
  const pending = withoutContinuation(G.pendingPlayCard);
  const cause = pending.zoneChangeCause;
  const pendingPlayCard: SavedPlacement =
    'remainingTargetIds' in owner
      ? {
          ...pending,
          fieldPlacementContinuation: {
            ...structuredClone(owner),
            movementBatchId: cause?.movementBatchId ?? '',
            sourceAbilityId: cause?.sourceAbilityId,
            movementCause: structuredClone(cause),
          },
        }
      : { ...pending, actionContinuation: structuredClone(owner) };
  return { ...G, activeResolution: resolution, pendingPlayCard };
}

function readProjectedOwner(saved: SavedPlacement): PlacementOwner | SuspendedMovement | undefined {
  const movement = saved.fieldPlacementContinuation;
  if (movement?.actionType) {
    const owner: SuspendedMovement & Partial<typeof movement> = {
      ...movement,
      actionType: movement.actionType,
    };
    delete owner.movementCause;
    delete owner.movementBatchId;
    delete owner.sourceAbilityId;
    return owner;
  }
  const action = saved.actionContinuation;
  if (action?.actionType) return { ...action, actionType: action.actionType };
}

// Untagged pre-upgrade saves still use the legacy reader, including its
// missing-cause recovery. A live resolution always takes precedence.
export function restorePlacementFromSave(G: GameState): GameState {
  const saved: SavedPlacement | undefined = G.pendingPlayCard;
  const active = G.activeResolution;
  if (!active || !saved || !(saved.actionContinuation || saved.fieldPlacementContinuation))
    return G;
  const owner = active.suspendedPlacement ?? readProjectedOwner(saved);
  if (!owner) return G;
  return {
    ...G,
    activeResolution: { ...active, suspendedPlacement: structuredClone(owner) },
    pendingPlayCard: withoutContinuation(saved),
  };
}
