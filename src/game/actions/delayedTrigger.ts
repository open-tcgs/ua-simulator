import { AbilityTiming, AbilityTimingSchema, DelayedTriggerAction, GameState } from '@core-types';
import { ResolverContext } from '../effectResolver/types';
import { matchesAuthoredAbility } from '../effectResolver/queries/abilityTargetChoiceHistory';
import { registerDelayedTrigger } from '../effectResolver/reactionRegistrations';

export const delayedTriggerHandler = (
  G: GameState,
  action: DelayedTriggerAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  const ability = action.delayedAbility;
  if (!ability) return 0;

  const timing = resolveDelayedTriggerTiming(action.abilityTiming, ability.timing);
  const observerId = action.abilityId ?? ability.id;
  if (action.oncePerTurn && G.turnHistory.usedAbilities.includes(observerId)) return 0;

  const chosenTargetIds = bindObserverTargets(G, action, sourceCardId);
  if (chosenTargetIds === null) return 0;

  const registered = registerDelayedTrigger(G, {
    type: 'delayedTrigger',
    timing,
    triggerEvent: action.triggerEvent,
    triggerRestrictions: action.triggerRestrictions,
    chosenTargetIds,
    ability,
    observerId,
    sourceCardId,
    playerId,
    duration: action.duration,
    ...observerUses(action),
    oncePerTurn: action.oncePerTurn,
    createdCorrelationId: ctx?.triggerContext?.correlationId,
  });

  return Number(registered);
};

function resolveDelayedTriggerTiming(
  actionTiming: DelayedTriggerAction['abilityTiming'],
  fallbackTiming: AbilityTiming,
): AbilityTiming {
  const parsedTiming = AbilityTimingSchema.safeParse(actionTiming);
  return parsedTiming.success ? parsedTiming.data : fallbackTiming;
}

function observerUses(action: DelayedTriggerAction) {
  return action.repeatUntilExpiry
    ? { repeatUntilExpiry: true as const }
    : { useLimit: action.useLimit ?? 1 };
}

// undefined keeps the turn-wide query. A self-reference binds immediately,
// waits for a first choice (empty array), or skips a declined choice (null).
function bindObserverTargets(
  G: GameState,
  action: DelayedTriggerAction,
  sourceCardId: string,
): string[] | null | undefined {
  const choice = action.triggerRestrictions?.chosenByAbilityThisTurn;
  const resolution = G.activeResolution;
  if (!choice?.sourceAbilityId || choice.expected === false) return;
  if (resolution?.sourceCardId !== sourceCardId) return;

  if (!matchesAuthoredAbility(resolution.ability?.id, choice.sourceAbilityId, sourceCardId)) return;
  return snapshotChoices(resolution.abilityChoiceIds);
}

function snapshotChoices(ids: string[] | undefined): string[] | null {
  if (!ids) return [];
  return ids.length ? [...ids] : null;
}
