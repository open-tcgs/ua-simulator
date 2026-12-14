import type { GameEvent, GameState, PendingAbility } from '@core-types';
import { isInteractiveAction } from '../interactiveActions';

function isImplicitTargetedLifeTrigger({ ability, context }: PendingAbility): boolean {
  if (ability.timing !== 'onTrigger') return false;
  if (
    ability.triggerType !== 'active' &&
    ability.triggerType !== 'special' &&
    ability.triggerType !== 'color'
  ) {
    return false;
  }
  if (hasSeparateAcceptance(ability) || context?.preconfirmedOptional) {
    return false;
  }

  return hasInteractiveFirstTarget(ability);
}

function hasInteractiveFirstTarget(ability: PendingAbility['ability']): boolean {
  const [action] = ability.actions;
  return (
    !!action &&
    'target' in action &&
    (action.target === 'choice' || action.target === 'opponentChoice') &&
    isInteractiveAction(action)
  );
}

function hasSeparateAcceptance(ability: PendingAbility['ability']): boolean {
  return Boolean(
    ability.confirmOptionalBeforeActions ||
    ability.optionalFallback ||
    ability.cost ||
    ability.choices?.length,
  );
}

function recordTriggerActivationIfRequired(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): void {
  if (pending.ability.timing !== 'onTrigger') return;

  const alreadyRecorded = G.turnHistory.events.some(
    (event) =>
      event.type === 'abilityActivated' &&
      event.abilityId === pending.ability.id &&
      event.sourceCardId === pending.sourceCardId &&
      event.playerId === activePlayerId,
  );
  if (alreadyRecorded) return;

  G.turnHistory.events.push({
    type: 'abilityActivated',
    abilityId: pending.ability.id,
    playerId: activePlayerId,
    timing: 'onTrigger',
    sourceCardId: pending.sourceCardId,
  });
}

export function recordAcceptedTrigger(
  G: GameState,
  pending: PendingAbility,
  playerId: string,
): void {
  if (!isImplicitTargetedLifeTrigger(pending)) {
    recordTriggerActivationIfRequired(G, pending, playerId);
  }
}

export function settleTargetedLifeTriggerActivation(
  G: GameState,
  pending: PendingAbility,
  actionIndex: number,
  committed: boolean,
): void {
  if (actionIndex !== 0 || !isImplicitTargetedLifeTrigger(pending)) return;
  if (committed) {
    recordTriggerActivationIfRequired(G, pending, pending.playerId);
    return;
  }

  removeLegacyPromptActivation(G, pending);
}

function removeLegacyPromptActivation(G: GameState, pending: PendingAbility): void {
  // Old saves may already have logged the prompt. Never remove a real
  // activation from before this card's latest Life damage reveal.
  const { events } = G.turnHistory;
  let activationIndex = -1;
  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (isLifeTriggerReveal(event, pending)) {
      if (activationIndex >= 0) removeHistoryEvent(G, activationIndex);
      return;
    }
    if (isMatchingActivation(event, pending)) {
      activationIndex = index;
    }
  }
}

function isLifeTriggerReveal(event: GameEvent, pending: PendingAbility): boolean {
  // Direct damage queues a normal onTrigger reveal, rather than a combat Life window.
  return (
    event.type === 'reveal' &&
    event.timing === 'onTrigger' &&
    (event.reason === 'lifeDamage' || event.reason === 'trigger') &&
    event.cardId === pending.sourceCardId &&
    event.playerId === pending.playerId
  );
}

function isMatchingActivation(event: GameEvent, pending: PendingAbility): boolean {
  return (
    event.type === 'abilityActivated' &&
    event.timing === 'onTrigger' &&
    event.abilityId === pending.ability.id &&
    event.sourceCardId === pending.sourceCardId &&
    event.playerId === pending.playerId
  );
}

function removeHistoryEvent(G: GameState, index: number): void {
  const { turnHistory } = G;
  turnHistory.events.splice(index, 1);
  if (index < turnHistory.processedEventCount) turnHistory.processedEventCount--;
}
