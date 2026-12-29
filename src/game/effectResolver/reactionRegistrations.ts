import type {
  CardInstance,
  DelayedTriggerAction,
  FieldEffect,
  GameState,
  ScheduleDelayedAbilityAction,
} from '@core-types';
import { projectResolvedCardSuppression } from '../attributes/projectLegacyResolvedAttributes';
import {
  clearResolvedFieldEffects,
  resolvedFieldEffects,
  someResolvedFieldEffect,
} from './resolvedFieldEffects';

type DelayedTrigger = Extract<FieldEffect, { type: 'delayedTrigger' }>;
type Replacement = Extract<FieldEffect, { type: 'replacementEffect' }>;

export function registerDelayedTrigger(
  G: GameState,
  registration: Omit<DelayedTrigger, 'duration'> & Pick<DelayedTriggerAction, 'duration'>,
): boolean {
  const { timing, observerId, sourceCardId, playerId, duration } = registration;
  const dedupeWithinPlay =
    registration.repeatUntilExpiry === true && !registration.continuousSourceAbilityId;
  // Each resolution watching its own selection earns a separate observer.
  if (
    !registration.chosenTargetIds &&
    someResolvedFieldEffect(
      G,
      'delayedTrigger',
      (effect) =>
        effect.timing === timing &&
        effect.observerId === observerId &&
        effect.sourceCardId === sourceCardId &&
        effect.playerId === playerId &&
        (!dedupeWithinPlay || effect.createdCorrelationId === registration.createdCorrelationId),
    )
  ) {
    return false;
  }

  const observer: DelayedTrigger = {
    ...registration,
    duration: duration === 'permanent' || duration === 'untilStartOfNextTurn' ? duration : 'turn',
  };
  if (observer.chosenTargetIds?.length === 0 && G.activeResolution) {
    (G.activeResolution.pendingChoiceObservers ??= []).push(observer);
  } else {
    G.fieldEffects.push(observer);
  }
  return true;
}

export function registerReplacement(
  G: GameState,
  registration: Omit<Replacement, 'replacementEffectId'>,
  registrationId?: string,
): void {
  const { sourceCardId, effectType } = registration;
  const prefix = registrationId
    ? `${sourceCardId}:${effectType}:${registrationId}`
    : `${sourceCardId}:${effectType}`;
  const existingIds = new Set(
    Array.from(
      resolvedFieldEffects(G, 'replacementEffect'),
      (effect) => effect.replacementEffectId,
    ),
  );
  // Expiration can leave a live record above the current array length.
  let sequence = G.fieldEffects.length;
  while (existingIds.has(`${prefix}:${sequence}`)) sequence++;
  G.fieldEffects.push({ ...registration, replacementEffectId: `${prefix}:${sequence}` });
}

export function clearAttackScopedReplacements(G: GameState): void {
  clearResolvedFieldEffects(
    G,
    (effect) => effect.type === 'replacementEffect' && effect.duration === 'attack',
  );
}

export function registerScheduledAbility(
  G: GameState,
  action: ScheduleDelayedAbilityAction,
  sourceCard: CardInstance,
  playerId: string,
  triggerPlayerId: string,
): void {
  const { delayedAbility, duration, resultKey } = action;
  const results = resultKey ? G.activeResolution?.savedActionResults?.[resultKey] : undefined;

  G.fieldEffects.push({
    type: 'delayedAbility',
    timing: delayedAbility.timing,
    abilityId: delayedAbility.id,
    ability: delayedAbility,
    sourceCard: {
      ...projectResolvedCardSuppression(G, sourceCard, null),
      ...('abilities' in sourceCard && { abilities: [delayedAbility] }),
      tempAbilities: [],
    },
    sourceCardId: sourceCard.gameCardId,
    playerId,
    triggerPlayerId,
    ...(resultKey && results ? { carriedActionResults: { [resultKey]: [...results] } } : {}),
    duration,
  });
}
