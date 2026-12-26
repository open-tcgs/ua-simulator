import type { EffectAction, GameState, PendingAbility } from '@core-types';
import type { TriggerContext } from '../types';
import { conditionsMet } from './conditions';
import { getEffectiveCount } from './getEffectiveCount';
import { getPlayerField } from './getPlayerField';

export function conditionalTargetEffect(
  G: GameState,
  action: EffectAction,
  playerId: string,
  sourceCardId?: string,
  context?: TriggerContext,
): EffectAction {
  if (!('replaceIf' in action) || !action.replaceIf) return action;
  const { replaceIf, ...original } = action;
  if (!conditionsMet(G, replaceIf, sourceCardId ?? '', playerId, context)) return original;
  const shared = {
    target: 'choice' as const,
    restrictions: action.restrictions,
    conditions: action.conditions,
    executeIfCount: action.executeIfCount,
    chosenTargets: action.chosenTargets,
    validTargets: action.validTargets,
    targetGroup: action.targetGroup,
    targetReplacementEffectId: action.targetReplacementEffectId,
    isInteractive: action.isInteractive,
  };
  return replaceIf.with === 'sideline'
    ? { ...shared, type: 'sideline' }
    : { ...shared, type: 'moveToZone', destinationZone: 'removal' };
}

function isPlainHandDiscard(action: Extract<EffectAction, { type: 'sideline' }>): boolean {
  const r = action.restrictions;
  return (
    r?.zones?.length === 1 &&
    r.zones[0] === 'hand' &&
    (!r.targetField || r.targetField === 'self') &&
    Object.keys(r).every((key) => key === 'zones' || key === 'targetField') &&
    !action.conditionalRestrictions &&
    !action.targetGroups &&
    !action.selectionRelation
  );
}

// A departure snapshot is fixed. Turn its unbounded hand discard into the same
// exact selection used for printed numeric discards, including the Skip guard.
function departureDiscard(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
): EffectAction {
  if (
    action.type !== 'sideline' ||
    action.target !== 'choice' ||
    action.dynamicCount?.source !== 'cardsUnderCount' ||
    action.dynamicCount.checkProperty !== 'triggeringCardPreviousState' ||
    action.isInteractive === false ||
    !isPlainHandDiscard(action)
  )
    return action;
  const amount = getEffectiveCount(G, action, sourceCardId, playerId);
  if (typeof amount !== 'number') return action;
  const count = Math.min(getPlayerField(G, playerId).hand.length, Math.max(0, Math.floor(amount)));
  const fixed = { ...action };
  delete fixed.dynamicCount;
  return {
    ...fixed,
    count,
    restrictions: { ...action.restrictions, minSelection: count, maxSelection: count },
    isInteractive: count > 0,
  };
}

/** Freeze only this pending copy before quoting protection and taxes for the choice. */
export function prepareTargetEffect(
  G: GameState,
  pending: PendingAbility,
  index: number,
  playerId: string,
): EffectAction {
  const action = pending.ability.actions[index];
  const replaced = conditionalTargetEffect(
    G,
    action,
    playerId,
    pending.sourceCardId,
    pending.context,
  );
  const effective = departureDiscard(G, replaced, pending.sourceCardId, playerId);
  if (effective !== action) {
    const actions = pending.ability.actions.slice();
    actions[index] = effective;
    pending.ability = { ...pending.ability, actions };
    if (G.activeResolution) G.activeResolution.ability = pending.ability;
  }
  return effective;
}
