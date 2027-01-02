import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type { CardInstance, FieldEffect, GameState } from '@core-types';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../selectors/cardRuntime';
import { hasConditionalReadyRestriction } from './queries/hasConditionalReadyRestriction';
import { findCardContainer } from './queries/findCardContainer';
import { hasLiveEffectAbility } from './queries/liveEffectProviders';
import { clearResolvedCardSuppression } from './mutators/resolvedCardSuppression';
import {
  clearResolvedFieldEffects,
  resolvedFieldEffects,
  someResolvedFieldEffect,
} from './resolvedFieldEffects';

type AutomaticReadyPhase = 'start' | 'end';
type StateChangeRestrictionEffect = Extract<FieldEffect, { type: 'stateChangeRestriction' }>;

function isOnFieldZone(zone?: string): boolean {
  return zone === 'frontLine' || zone === 'energyLine';
}

function isIntrinsicReadySuppressed(G: GameState, card: CardInstance, ownerId: string): boolean {
  const source = findCardContainer(G, card.gameCardId);
  if (!source || !isOnFieldZone(source.zone) || source.playerId !== ownerId) return false;
  return isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G);
}

function hasIntrinsicReadyRestriction(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  actorId?: string,
): boolean {
  return (
    !!resolveCardDefinition(card).intrinsicReadyRestriction?.onlyByControllerAbility &&
    (actorId === undefined || ownerId !== actorId) &&
    !isIntrinsicReadySuppressed(G, card, ownerId)
  );
}

function isActiveStateChangeRestriction(
  effect: FieldEffect,
): effect is StateChangeRestrictionEffect {
  return effect.type === 'stateChangeRestriction';
}

function isFixedTargetOwnerDuration(effect: StateChangeRestrictionEffect): boolean {
  return effect.duration === 'untilEndOfTargetOwnersNextAttackPhase';
}

function isTargetOwnedDuration(effect: StateChangeRestrictionEffect): boolean {
  return (
    effect.duration === 'turn' ||
    effect.duration === 'untilStartOfNextTurn' ||
    effect.duration === 'untilNextReady' ||
    isFixedTargetOwnerDuration(effect)
  );
}

function isValidStateChangeRestrictionTarget(
  G: GameState,
  effect: StateChangeRestrictionEffect,
): boolean {
  const target = findCardContainer(G, effect.targetCardId);
  const targetIsInRequiredZone =
    isTargetOwnedDuration(effect) || effect.duration === 'whileSourceOnFrontLine'
      ? isOnFieldZone(target?.zone)
      : target?.zone === 'frontLine';
  return Boolean(target && target.playerId === effect.targetOwner && targetIsInRequiredZone);
}

function isValidStateChangeRestrictionSource(
  G: GameState,
  effect: StateChangeRestrictionEffect,
): boolean {
  const source = findCardContainer(G, effect.sourceCardId);
  if (!source || source.playerId !== effect.playerId) return false;
  if (effect.duration !== 'whileSourceOnFrontLine') return isOnFieldZone(source.zone);
  if (source.zone !== 'frontLine') return false;
  const provider = source.container.find((card) => card?.gameCardId === effect.sourceCardId);
  return (
    !!provider && !isCardAbilitiesSuppressed(provider, G) && !isCardBaseSuppressed(provider, G)
  );
}

/** A later return before maintenance cannot restore a broken link (Q933, Q934). */
export function releaseFrontLineReadyLinks(G: GameState, cardId: string, leftField = false): void {
  clearResolvedFieldEffects(
    G,
    (effect) =>
      isActiveStateChangeRestriction(effect) &&
      effect.duration === 'whileSourceOnFrontLine' &&
      (effect.sourceCardId === cardId || (leftField && effect.targetCardId === cardId)),
  );
}

function isStateChangeRestrictionExpired(
  G: GameState,
  effect: StateChangeRestrictionEffect,
): boolean {
  if (!isValidStateChangeRestrictionTarget(G, effect)) return true;
  return !isTargetOwnedDuration(effect) && !isValidStateChangeRestrictionSource(G, effect);
}

export function pruneExpiredStateChangeRestrictions(G: GameState): void {
  clearResolvedFieldEffects(
    G,
    (effect) =>
      isActiveStateChangeRestriction(effect) && isStateChangeRestrictionExpired(G, effect),
  );
}

function isCombatRestriction(
  effect: FieldEffect,
): effect is Extract<FieldEffect, { type: 'attackingRestriction' | 'blockingRestriction' }> {
  return effect.type === 'attackingRestriction' || effect.type === 'blockingRestriction';
}

function isFixedOwnerCombatRestriction(
  effect: FieldEffect,
  playerId: string,
): effect is Extract<FieldEffect, { type: 'attackingRestriction' | 'blockingRestriction' }> {
  return (
    isCombatRestriction(effect) &&
    effect.duration === 'untilEndOfTargetOwnersNextAttackPhase' &&
    effect.targetOwner === playerId
  );
}

/**
 * Ends fixed rest locks for the player whose attack phase just completed.
 * This deliberately removes only the new target-owned duration; legacy
 * source-bound restrictions retain their existing expiry semantics.
 */
export function releaseTargetOwnersNextAttackPhaseRestrictions(
  G: GameState,
  playerId: string,
): void {
  clearResolvedFieldEffects(
    G,
    (effect) =>
      isFixedOwnerCombatRestriction(effect, playerId) ||
      (isActiveStateChangeRestriction(effect) &&
        isFixedTargetOwnerDuration(effect) &&
        effect.targetOwner === playerId),
  );
  const fieldCardIds = new Set(
    [G.playerField, G.playerTwoField]
      .flatMap((field) => [...field.frontLine, ...field.energyLine])
      .filter(Boolean)
      .map((card) => card.gameCardId),
  );
  clearResolvedCardSuppression(
    G,
    (effect) =>
      effect.duration === 'untilEndOfTargetOwnersNextAttackPhase' &&
      effect.targetOwner === playerId &&
      fieldCardIds.has(effect.targetCardId),
  );
  for (const field of [G.playerField, G.playerTwoField]) {
    for (const card of [...field.frontLine, ...field.energyLine].filter(Boolean)) {
      const effects = card.suppressionEffects ?? [];
      const remainingEffects = effects.filter(
        (effect) =>
          !(
            effect.duration === 'untilEndOfTargetOwnersNextAttackPhase' &&
            effect.targetOwner === playerId
          ),
      );
      card.suppressionEffects = remainingEffects;
    }
  }
}

/**
 * Remove effects that belong to one continuous field presence of the target.
 * A later re-entry with the same game-card id starts without those effects.
 */
export function clearTargetRestrictionsForFieldDeparture(
  G: GameState,
  targetCardId: string,
  targetOwner: string,
): void {
  G.fieldEffects = G.fieldEffects.flatMap((effect): FieldEffect[] => {
    if (!isCombatRestriction(effect) || !effect.targetCardIds?.includes(targetCardId)) {
      return [effect];
    }
    const targetCardIds = effect.targetCardIds.filter((id) => id !== targetCardId);
    return targetCardIds.length ? [{ ...effect, targetCardIds }] : [];
  });

  clearResolvedFieldEffects(
    G,
    (effect) =>
      (effect.type === 'costReplacement' && effect.targetCardId === targetCardId) ||
      (isActiveStateChangeRestriction(effect) &&
        isTargetOwnedDuration(effect) &&
        effect.targetCardId === targetCardId &&
        effect.targetOwner === targetOwner),
  );
  const target = findCardContainer(G, targetCardId);
  if (!target || target.playerId !== targetOwner) return;
  clearResolvedCardSuppression(
    G,
    (effect) =>
      effect.duration === 'untilEndOfTargetOwnersNextAttackPhase' &&
      effect.targetCardId === targetCardId &&
      effect.targetOwner === targetOwner,
  );
  const targetCard = target.container.find((card) => card?.gameCardId === targetCardId);
  if (!targetCard) return;
  const effects = targetCard.suppressionEffects ?? [];
  const remainingEffects = effects.filter(
    (effect) =>
      !(
        effect.duration === 'untilEndOfTargetOwnersNextAttackPhase' &&
        effect.targetOwner === targetOwner
      ),
  );
  targetCard.suppressionEffects = remainingEffects;
}

function isActiveReadyRestriction(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  restrictionKind: StateChangeRestrictionEffect['restrictionKind'],
  phase?: AutomaticReadyPhase,
): boolean {
  pruneExpiredStateChangeRestrictions(G);

  for (const effect of resolvedFieldEffects(G, 'stateChangeRestriction')) {
    if (effect.restrictionKind !== restrictionKind) continue;
    if (phase && !effect.duringPhases.includes(phase)) continue;
    if (
      effect.targetCardId === card.gameCardId &&
      effect.targetOwner === ownerId &&
      effect.fromState === 'resting' &&
      effect.toState === 'active'
    )
      return true;
  }
  return false;
}

export function canAutomaticallyReadyCard(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  phase: AutomaticReadyPhase,
): boolean {
  return (
    !hasConditionalReadyRestriction(G, card, ownerId) &&
    !hasIntrinsicReadyRestriction(G, card, ownerId) &&
    !isActiveReadyRestriction(G, card, ownerId, 'preventReady') &&
    !isActiveReadyRestriction(G, card, ownerId, 'preventAutomaticReady', phase)
  );
}

/**
 * Maintenance still consumes a phase-specific automatic-ready lock when an
 * intrinsic restriction keeps the card resting. This preserves the printed
 * "next one" duration without allowing the intrinsic card to become active.
 */
export function shouldConsumeAutomaticReadyStep(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  phase: AutomaticReadyPhase,
): boolean {
  if (canAutomaticallyReadyCard(G, card, ownerId, phase)) return true;
  if (hasConditionalReadyRestriction(G, card, ownerId)) return false;
  if (
    resolveCardDefinition(card).intrinsicReadyRestriction?.onlyByControllerAbility &&
    !isIntrinsicReadySuppressed(G, card, ownerId)
  ) {
    // Intrinsic cards never reach active through maintenance; the numeric
    // counter may only consume extra duration above the permanent resting 1.
    return card.restForDuration > 1 && !isActiveReadyRestriction(G, card, ownerId, 'preventReady');
  }
  return false;
}

/**
 * Returns whether a resting counter-1 card should receive its printed
 * end-phase Ready/Keep choice. The metadata is intentionally read-only here;
 * the end-stage owns the cursor and applies the selected branch.
 */
export function canOfferOptionalReadyAtEndPhase(
  G: GameState,
  card: CardInstance,
  ownerId: string,
): boolean {
  if (
    card.restForDuration !== 1 ||
    hasPendingReadySkip(G, card.gameCardId, ownerId) ||
    !canAutomaticallyReadyCard(G, card, ownerId, 'end')
  ) {
    return false;
  }

  return hasLiveEffectAbility(
    G,
    card,
    { playerId: ownerId, turnPlayerId: ownerId },
    {
      route: 'self',
      printedOnly: true,
      selectAbility: (ability) =>
        ability.timing === 'continuous' &&
        ability.optionalReadyAtEndPhase === true &&
        (ability.conditions ?? []).some((condition) => condition.type === 'duringYourTurn'),
    },
  );
}

export function hasPendingReadySkip(G: GameState, cardId: string, playerId: string): boolean {
  return someResolvedFieldEffect(
    G,
    'stateChangeRestriction',
    (effect) =>
      effect.restrictionKind === 'skipNextReady' &&
      effect.targetCardId === cardId &&
      effect.targetOwner === playerId,
  );
}

export function consumePendingReadySkip(G: GameState, cardId: string, playerId: string): boolean {
  if (!hasPendingReadySkip(G, cardId, playerId)) return false;
  clearResolvedFieldEffects(
    G,
    (effect) =>
      effect.type === 'stateChangeRestriction' &&
      effect.restrictionKind === 'skipNextReady' &&
      effect.targetCardId === cardId &&
      effect.targetOwner === playerId,
  );
  return true;
}

/** Advance a resting card's counter unless this maintenance window consumes its next-ready lock. */
export function consumeMaintenanceReadyStep(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  phase: AutomaticReadyPhase,
): boolean {
  if (consumePendingReadySkip(G, card.gameCardId, ownerId)) return false;
  return card.restForDuration > 0 && shouldConsumeAutomaticReadyStep(G, card, ownerId, phase);
}

/** Whether an ability or effect may switch this card from resting to active. */
export function canReadyCard(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  actorId?: string,
): boolean {
  return (
    !hasConditionalReadyRestriction(G, card, ownerId) &&
    !isActiveReadyRestriction(G, card, ownerId, 'preventReady') &&
    !hasIntrinsicReadyRestriction(G, card, ownerId, actorId)
  );
}
