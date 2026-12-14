import type { EffectAction, GameState } from '@core-types';
import { getValidTargetsForAction } from './getValidTargetsForAction';

function isHandDiscardAction(
  action: EffectAction,
): action is Extract<EffectAction, { type: 'sideline' | 'moveToZone' }> {
  return (
    (action.type === 'sideline' ||
      (action.type === 'moveToZone' && action.destinationZone === 'sidelined')) &&
    !!action.restrictions?.zones?.includes('hand')
  );
}

function isHandMovementAction(
  action: EffectAction,
): action is Extract<EffectAction, { type: 'sideline' | 'moveToZone' }> {
  return (
    (action.type === 'sideline' ||
      (action.type === 'moveToZone' && action.destinationZone !== 'hand')) &&
    !!action.restrictions?.zones?.includes('hand')
  );
}

/** Counted hand-to-sideline actions are discards, regardless of action spelling. */
export function getHandDiscardSelectionMin(action: EffectAction): number | undefined {
  if (!isHandDiscardAction(action)) return undefined;
  const allowedCounts = action.restrictions?.allowedSelectionCounts;
  if (allowedCounts) return Math.min(...allowedCounts);
  const actionMinimum = action.type === 'moveToZone' ? action.minSelection : undefined;
  return (
    action.restrictions?.minSelection ??
    actionMinimum ??
    (typeof action.count === 'number' ? action.count : undefined)
  );
}

function getHandMovementSelectionMin(action: EffectAction): number | undefined {
  if (!isHandMovementAction(action)) return undefined;
  const allowedCounts = action.restrictions?.allowedSelectionCounts;
  if (allowedCounts) return Math.min(...allowedCounts);
  const actionMinimum = action.type === 'moveToZone' ? action.minSelection : undefined;
  return (
    action.restrictions?.minSelection ??
    actionMinimum ??
    (typeof action.count === 'number' ? action.count : undefined)
  );
}

/** A committed required discard cannot be abandoned by skipping the whole ability.
 * The requirement must also be meetable: with fewer eligible targets than the
 * minimum, no confirm can succeed, so skipping stays legal (otherwise the
 * prompt softlocks with no valid exit). */
export function hasMandatoryHandDiscard(G: GameState): boolean {
  const active = G.activeResolution;
  const pending = G.pendingAbilities[0];
  if (!active || !pending || active.isPayingCost) return false;
  const index = active.actionIndex ?? 0;
  // An optional ability may still be declined before any of its actions execute.
  if (pending.ability.optional && index === 0) return false;
  const action = pending.ability.actions[index];
  if (!action) return false;
  const min = getHandDiscardSelectionMin(action);
  if (min === undefined || min <= 0) return false;
  // Query authoritative eligibility rather than trusting a cached/view-filtered list.
  return (
    getValidTargetsForAction(G, action, pending.playerId, pending.sourceCardId, pending.context)
      .length >= min
  );
}

/** A committed required hand movement cannot abandon the whole ability.
 * Unlike the discard-specific guard, this also covers destination changes such
 * as returning a hand card to the bottom of the deck. */
export function hasMandatoryHandMovement(G: GameState): boolean {
  const active = G.activeResolution;
  const pending = G.pendingAbilities[0];
  if (!active || !pending || active.isPayingCost) return false;
  const index = active.actionIndex ?? 0;
  // An optional ability may still be declined before any of its actions execute.
  if (pending.ability.optional && index === 0) return false;
  const action = pending.ability.actions[index];
  if (!action) return false;
  const min = getHandMovementSelectionMin(action);
  if (min === undefined || min <= 0) return false;
  // Query authoritative eligibility rather than trusting a cached/view-filtered list.
  return (
    getValidTargetsForAction(G, action, pending.playerId, pending.sourceCardId, pending.context)
      .length >= min
  );
}
