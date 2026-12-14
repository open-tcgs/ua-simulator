import type { GameState } from '@core-types';

/**
 * Movement intent is recorded when the field-capacity decision is created.
 */
export function isFieldMoveReplacement(
  pendingPlayCard: GameState['pendingPlayCard'] | undefined,
): boolean {
  return (
    pendingPlayCard?.placementKind === 'movement' || !!pendingPlayCard?.fieldPlacementContinuation
  );
}

export function isRequiredFieldMovement(pending: GameState['pendingPlayCard']): boolean {
  return (
    isFieldMoveReplacement(pending) &&
    (pending?.fromZone === 'frontLine' || pending?.fromZone === 'energyLine')
  );
}
