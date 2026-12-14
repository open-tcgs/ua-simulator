import { AbilityTiming, AbilityTimingSchema, DelayedTriggerAction, GameState } from '@core-types';
import { ResolverContext } from '../effectResolver/types';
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

  const registered = registerDelayedTrigger(G, {
    type: 'delayedTrigger',
    timing,
    triggerEvent: action.triggerEvent,
    triggerRestrictions: action.triggerRestrictions,
    ability,
    observerId,
    sourceCardId,
    playerId,
    duration: action.duration,
    ...(action.repeatUntilExpiry
      ? { repeatUntilExpiry: true as const }
      : { useLimit: action.useLimit ?? 1 }),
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
