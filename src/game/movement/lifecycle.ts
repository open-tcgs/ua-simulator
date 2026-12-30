import { getAllAbilities, getGrantedAbilities } from '../selectors/cardRuntime';
import type { Field } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../atoms/runtimeCard';
import type { ResolverContext, TriggerContext } from '../effectResolver/types';
import type { MovementLifecycleInput, MovementPreviousState } from './contracts';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import { findCardById } from '../effectResolver/queries/findCardById';
import { updateEnergyAvailable } from '../effectResolver/mutators/updateEnergyAvailable';
import {
  clearFixedTargetOwnerRestrictionsForFieldDeparture,
  releaseFrontLineReadyLinks,
} from '../effectResolver/automaticReady';
import { clearResolvedFieldEffects } from '../effectResolver/resolvedFieldEffects';
import { removePassiveFieldEffectsForSource } from '../effectResolver/passiveFieldEffects';
import { clearResolvedCardSuppression } from '../effectResolver/mutators/resolvedCardSuppression';
import {
  triggerAbilities,
  type TriggerAbilityOptions,
} from '../effectResolver/logic/triggerAbility/triggerAbilities';
import {
  usesDepartureUnderCards,
  hasQueuedDepartureUnderCards,
} from '../effectResolver/mutators/departureUnderCards';
import { clearTemporaryEffects, dumpHostUnderCards } from './stackTopology';
import { triggerSidelineEntry } from './sidelineEntry';
import { triggerUnderCardSideline } from './underCardDeparture';
import { recordSidelinedEvent, resolveMovementPhase } from './events';
import { isFieldLineZone } from './placement';

const TEMPORARY_EFFECT_CLEARING_ZONES = new Set(['sidelined', 'removal', 'hand', 'deck', 'life']);

export function clearWhileSourceOnFieldSuppression(
  G: GameState,
  sourceCardId: string,
  departedTargetId?: string,
): void {
  clearResolvedCardSuppression(
    G,
    (effect) =>
      effect.duration === 'whileSourceOnField' &&
      (effect.sourceCardId === sourceCardId || effect.targetCardId === departedTargetId),
  );

  const cards = [G.playerField, G.playerTwoField]
    .flatMap((field) => [...field.frontLine, ...field.energyLine])
    .filter(Boolean);
  const departedTarget = departedTargetId ? findCardById(G, departedTargetId) : undefined;
  if (departedTarget) cards.push(departedTarget);
  for (const card of cards) {
    if (!card.suppressionEffects?.length) continue;
    card.suppressionEffects = card.suppressionEffects.filter(
      (effect) =>
        effect.duration !== 'whileSourceOnField' ||
        (effect.sourceCardId !== sourceCardId && card.gameCardId !== departedTargetId),
    );
  }
}

export function cleanFieldDepartureState(G: GameState, cardId: string, playerId: string): void {
  // Visibility and attachment placement can store a copy of the extracted card.
  const committedCard = findCardById(G, cardId);
  if (committedCard) committedCard.restForDuration = Math.min(committedCard.restForDuration, 1);
  releaseFrontLineReadyLinks(G, cardId, true);
  clearFixedTargetOwnerRestrictionsForFieldDeparture(G, cardId, playerId);
  clearResolvedFieldEffects(
    G,
    (effect) =>
      effect.type === 'stateChangeRestriction' &&
      effect.duration === 'whileSourceOnField' &&
      (effect.sourceCardId === cardId || effect.targetCardId === cardId),
  );
  clearWhileSourceOnFieldSuppression(G, cardId, cardId);
  removePassiveFieldEffectsForSource(G, cardId);
}

/** Consume committed movement after placement and combat-reference maintenance. */
export function runCommittedMovementLifecycle(
  G: GameState,
  card: CardInstance,
  targetField: Field,
  lifecycle: MovementLifecycleInput,
) {
  const { event, sourceCardId, previousState, placedInSideline = false } = lifecycle;
  const { from, to: finalToZone, playerId, zoneChangeCause } = event;
  const source = { playerId, zone: from };
  if (source.zone === 'energyLine' || finalToZone === 'energyLine') {
    updateEnergyAvailable(G, targetField, source.playerId);
  }

  if (isSideliningDestination(finalToZone, placedInSideline)) {
    recordSidelinedEvent(
      G,
      card,
      source,
      sourceCardId,
      zoneChangeCause,
      previousState?.sidelinedCardSnapshot,
    );
  }

  if (lifecycle.deferTriggers) {
    const grants = getGrantedAbilities(card, G);
    const options: TriggerAbilityOptions | undefined = grants.length
      ? { movementSourceGrants: { cardId: card.gameCardId, abilities: grants } }
      : undefined;
    cleanAfterMovement(G, card, lifecycle);
    lifecycle.deferTriggers(() => dispatchMovementTriggers(G, card, source, lifecycle, options));
    return;
  }
  dispatchMovementTriggers(G, card, source, lifecycle);
  cleanAfterMovement(G, card, lifecycle);
}

function dispatchMovementTriggers(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  lifecycle: MovementLifecycleInput,
  options?: TriggerAbilityOptions,
) {
  const {
    event: { to: finalToZone, zoneChangeCause },
    sourceCardId: causeCardId,
    ctx,
    previousState,
    sidelineEntryAbilityIds,
    placedInSideline = false,
    orderWithUnderCardDeparture,
  } = lifecycle;
  const triggerContext = buildMovementTriggerContext(
    G,
    card,
    source,
    finalToZone,
    causeCardId,
    ctx,
    zoneChangeCause,
    previousState,
  );

  if (finalToZone === 'sidelined') {
    triggerContext.underCardMovement = previousState?.underCardMovement;
    triggerSidelineEntry(G, card, triggerContext, sidelineEntryAbilityIds, options);
  }
  triggerCommittedZoneAbilities(
    G,
    source.zone,
    finalToZone,
    triggerContext,
    ctx,
    placedInSideline,
    orderWithUnderCardDeparture,
    options,
  );
  if (finalToZone === 'sidelined') flushUnclaimedStack(G, card, source, previousState);
  triggerUnderCardHandMovement(G, triggerContext, previousState?.underCardMovement, ctx);
}

function cleanAfterMovement(G: GameState, card: CardInstance, lifecycle: MovementLifecycleInput) {
  const { from, to, cardId, playerId } = lifecycle.event;
  if (isFieldLineZone(from) && !isFieldLineZone(to)) {
    cleanFieldDepartureState(G, cardId, playerId);
  }

  if (TEMPORARY_EFFECT_CLEARING_ZONES.has(to)) {
    clearTemporaryEffects(G, card);
  }
}

function flushUnclaimedStack(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  previousState?: MovementPreviousState,
) {
  // Conditional/suppressed/invalid triggers must not leave an orphaned private stack.
  if (
    card.cardsUnder?.length &&
    getAllAbilities(card, G).some(usesDepartureUnderCards) &&
    !hasQueuedDepartureUnderCards(G, card.gameCardId)
  ) {
    dumpHostUnderCards(G, card.gameCardId, {
      hostCardId: card.gameCardId,
      hostOwnerId: source.playerId,
      hostZone: source.zone,
      hostCardSnapshot: previousState?.sidelinedCardSnapshot,
    });
  }
}

function isSideliningDestination(toZone: string, placedInSideline: boolean): boolean {
  return toZone === 'sidelined' && !placedInSideline;
}

/** Resolution is temporary for the damaged Life card, not its origin for observers. */
function settledLifeContext(G: GameState, movement: TriggerContext): TriggerContext | undefined {
  const active = G.activeResolution;
  if (
    active?.ability?.timing !== 'onTrigger' ||
    !active.sourceCardId ||
    active.sourceCardId !== movement.triggeringCardId ||
    active.context?.sourceCardId !== active.sourceCardId
  )
    return undefined;
  return {
    ...movement,
    previousZone: 'life',
    turnPlayerId: active.context.turnPlayerId ?? movement.turnPlayerId,
    reason: active.context.reason ?? 'ability',
  };
}

function triggerCommittedSidelining(
  G: GameState,
  sourceZone: string,
  finalToZone: string,
  triggerContext: TriggerContext,
  ctx: ResolverContext | undefined,
  placedInSideline: boolean,
  orderWithUnderCardDeparture: boolean,
  options?: TriggerAbilityOptions,
): void {
  if (placedInSideline) return;
  if (sourceZone === 'under' && finalToZone === 'sidelined') {
    triggerUnderCardSideline(G, triggerContext, ctx);
  } else if (sourceZone === 'sidelined' || finalToZone === 'sidelined') {
    const life = sourceZone === 'resolution' ? settledLifeContext(G, triggerContext) : undefined;
    triggerAbilities(
      G,
      'onSidelined',
      life ?? triggerContext,
      ctx,
      [],
      !!life || orderWithUnderCardDeparture,
      options,
    );
  }
}

function triggerCommittedZoneAbilities(
  G: GameState,
  sourceZone: string,
  finalToZone: string,
  triggerContext: TriggerContext,
  ctx?: ResolverContext,
  placedInSideline = false,
  orderWithUnderCardDeparture = false,
  options?: TriggerAbilityOptions,
): void {
  triggerCommittedSidelining(
    G,
    sourceZone,
    finalToZone,
    triggerContext,
    ctx,
    placedInSideline,
    orderWithUnderCardDeparture,
    options,
  );
  if (finalToZone === 'removal') triggerAbilities(G, 'onRemoved', triggerContext, ctx, [], true);
  const fieldZones = ['frontLine', 'energyLine'];
  const sourceIsField = fieldZones.includes(sourceZone);
  if (sourceIsField && fieldZones.includes(finalToZone) && sourceZone !== finalToZone) {
    triggerAbilities(G, 'onLineMoved', triggerContext, ctx);
  }
  if (sourceIsField && !fieldZones.includes(finalToZone)) {
    triggerAbilities(G, 'onLeavesField', triggerContext, ctx);
  }
}

function triggerUnderCardHandMovement(
  G: GameState,
  triggerContext: TriggerContext,
  underMovement: MovementPreviousState['underCardMovement'],
  ctx?: ResolverContext,
) {
  if (
    underMovement?.to === 'hand' &&
    (underMovement.hostZone === 'frontLine' || underMovement.hostZone === 'energyLine')
  ) {
    const host = findCardById(G, underMovement.hostCardId);
    if (host) {
      triggerAbilities(
        G,
        'onUnderCardAddedToHand',
        {
          ...triggerContext,
          playerId: underMovement.hostOwnerId,
          sourceCardId: host.gameCardId,
          triggeringCardId: host.gameCardId,
          underCardMovement: underMovement,
        },
        ctx,
        [host],
        true,
      );
    }
  }
}

export function buildMovementTriggerContext(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  finalToZone: string,
  causeCardId?: string,
  ctx?: ResolverContext,
  zoneChangeCause?: ZoneChangeCause,
  previousState?: MovementPreviousState,
): TriggerContext {
  const reason = zoneChangeCause?.category === 'rule' ? undefined : zoneChangeCause?.category;

  return {
    playerId: source.playerId,
    turnPlayerId: getTurnPlayerId(G, ctx?.triggerContext) ?? G.turnPlayerId,
    triggeringCardId: card.gameCardId,
    causeCardId,
    previousZone: source.zone,
    phase: resolveMovementPhase(G, source.zone, finalToZone, zoneChangeCause),
    destinationZone: finalToZone,
    previousPlayerId: source.playerId,
    reason,
    zoneChangeCause,
    movementBatchId: zoneChangeCause?.movementBatchId,
    ...(previousState ? { triggeringCardPreviousState: previousState } : {}),
  };
}
