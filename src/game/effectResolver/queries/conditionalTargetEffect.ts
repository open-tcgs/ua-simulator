import type { EffectAction, GameState, PendingAbility } from '@core-types';
import type { TriggerContext } from '../types';
import { conditionsMet } from './conditions';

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

/** Freeze only this pending copy before quoting protection and taxes for the choice. */
export function prepareTargetEffect(
  G: GameState,
  pending: PendingAbility,
  index: number,
  playerId: string,
): EffectAction {
  const action = pending.ability.actions[index];
  const effective = conditionalTargetEffect(
    G,
    action,
    playerId,
    pending.sourceCardId,
    pending.context,
  );
  if (effective !== action) {
    const actions = pending.ability.actions.slice();
    actions[index] = effective;
    pending.ability = { ...pending.ability, actions };
    if (G.activeResolution) G.activeResolution.ability = pending.ability;
  }
  return effective;
}
