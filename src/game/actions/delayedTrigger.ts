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

  // A self-reference means the choices of this invocation. The authored ID
  // alone also matches other copies and previous plays of this same card.
  const choice = action.triggerRestrictions?.chosenByAbilityThisTurn;
  const resolution = G.activeResolution;
  const authoredId = choice?.sourceAbilityId;
  const abilityId = resolution?.ability?.id;
  const bindChoices =
    authoredId &&
    choice.expected !== false &&
    resolution?.sourceCardId === sourceCardId &&
    (abilityId === authoredId || abilityId === `${authoredId}-${sourceCardId}`);
  const chosenTargetIds = bindChoices ? resolution.abilityChoiceIds : undefined;
  if (bindChoices && !chosenTargetIds?.length) return 0;

  const registered = registerDelayedTrigger(G, {
    type: 'delayedTrigger',
    timing,
    triggerEvent: action.triggerEvent,
    triggerRestrictions: action.triggerRestrictions,
    ...(chosenTargetIds && { chosenTargetIds: [...chosenTargetIds] }),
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
