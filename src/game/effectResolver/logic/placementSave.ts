import type { GameState, ZoneChangeCause } from '@core-types';
import type {
  PlacementOwner,
  SuspendedMovement,
} from '../../../types/gameState/resolution/activeResolution';

// Read pre-upgrade prompts without changing the state during legality checks.
// Only new resolutions write suspension data.
type SavedPlacement = NonNullable<GameState['pendingPlayCard']> & {
  actionContinuation?: Omit<PlacementOwner, 'actionType'>;
  fieldPlacementContinuation?: Omit<SuspendedMovement, 'actionType'> & {
    movementCause?: ZoneChangeCause;
  };
};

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
  return { ...saved, actionType };
}

export function placementCause(pending: SavedPlacement) {
  return pending.zoneChangeCause ?? pending.fieldPlacementContinuation?.movementCause;
}

export function isSavedMovement(pending: SavedPlacement | undefined): boolean {
  return !!pending?.fieldPlacementContinuation;
}

// A second overflow can replace the old pending card before its action finishes.
export function carryPlacementOwner(G: GameState, previous: SavedPlacement | undefined): void {
  if (!previous?.actionContinuation || !G.activeResolution) return;
  G.activeResolution.suspendedPlacement = placementSuspension(G, previous);
}
