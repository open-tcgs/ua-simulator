import { cardStorage } from './cardStorage';
import { setCardVisibilityPublic } from '../visibility';
import { getAllAbilities } from '../selectors/cardRuntime';
import type {
  CardAbility,
  CardsUnder,
  CardVisibility,
  EffectAction,
  Field,
  GameState,
  ZoneChangeCause,
} from '@core-types';
import type { CardInstance } from '../atoms/runtimeCard';
import {
  hasQueuedDepartureUnderCards,
  usesDepartureUnderCards,
} from '../effectResolver/mutators/departureUnderCards';
import { clearRaidTargetFieldEffects } from '../effectResolver/mutators/clearRaidTargetFieldEffects';
import { clearCardUsedAbilities } from '../effectResolver/mutators/markAbilityUsed';
import { clearMovedResolvedAttributes } from '../attributes/resolvedAttributeLifecycle';
import { clearResolvedCardEffects } from '../effectResolver/mutators/resolvedCardEffects';
import { placeCardInSideline } from './sidelineEntry';
import { captureUnderCardDeparture, type FormerUnderCardHost } from './underCardDeparture';
import { findCardById } from '../effectResolver/queries/findCardById';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { isAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import { syncPassiveStatModifierFieldEffects } from '../effectResolver/passiveFieldEffects/sync';

export function clearRaidBaseLink(card: CardInstance): void {
  card.isRaided = false;
  card.raidedCard = undefined;
}

export function setRaidBaseLink(card: CardInstance, baseCardId: string): void {
  card.isRaided = true;
  card.raidedCard = baseCardId;
}

export function attachRevealedCard(parent: CardInstance, card: CardInstance): void {
  cardStorage.replaceZone(parent, 'cardsUnder', [
    ...(parent.cardsUnder ?? []),
    { ...card, visibility: 'private' },
  ]);
}

export function getAttachmentHost(G: GameState, hostId: string): CardInstance | undefined {
  const host = findCardContainer(G, hostId);
  if (!host || !['frontLine', 'energyLine', 'sidelined', 'removal'].includes(host.zone)) {
    return undefined;
  }
  return host.container.find((card) => card?.gameCardId === hostId);
}

export function canAttachCardUnder(
  G: GameState,
  cardId: string,
  hostId: string,
  currentHostId?: string,
): boolean {
  if (cardId === hostId || currentHostId === hostId) return false;
  return !!getAttachmentHost(G, hostId);
}

export function promoteDirectRaidBase(
  G: GameState,
  source: { container: CardInstance[]; playerId: string },
  topIndex: number,
  top: CardInstance,
  base: CardInstance,
  attachments: CardsUnder[],
): void {
  clearRaidCardEffects(base);
  clearRaidTargetFieldEffects(G, base.gameCardId);
  clearCardUsedAbilities(G, base);
  cardStorage.replaceZone(base, 'cardsUnder', attachments.slice(1));
  base.restForDuration = Math.min(top.restForDuration ?? 0, 1);
  base.visibility = 'public';
  cardStorage.replaceAt(source.container, topIndex, base);
  syncPassiveStatModifierFieldEffects(G, base, source.playerId);
  clearRaidBaseLink(top);
  cardStorage.replaceZone(top, 'cardsUnder', []);
}

export function clearRaidCardEffects(card: CardInstance): void {
  card.tempBP = 0;
  card.tempBPEffects = [];
  card.tempKeywords = {};
  card.tempAbilities = [];
  card.tempEnergyGeneration = 0;
  card.abilitiesSuppressed = false;
  card.suppressedTimings = [];
  card.suppressionEffects = [];
}

function tuckRaidCard(card: CardInstance, visibility: CardsUnder['visibility']): CardsUnder {
  const tucked = { ...card, visibility, cardsUnder: [] };
  clearRaidCardEffects(tucked);
  return tucked;
}

export function applySteppedRaid(raidCard: CardInstance, targetCard: CardInstance): CardInstance {
  const targetCardsUnder = targetCard.cardsUnder ?? [];
  const cardUnder = tuckRaidCard(targetCard, 'private');

  return {
    ...raidCard,
    visibility: 'public',
    isRaided: true,
    raidedCard: targetCard.raidedCard || targetCard.gameCardId,
    cardsUnder: [...(raidCard.cardsUnder || []), cardUnder, ...targetCardsUnder],
  };
}

export function applyRaid(raidCard: CardInstance, targetCard: CardInstance): CardInstance {
  if (targetCard.isRaided) {
    return applySteppedRaid(raidCard, targetCard);
  }

  const targetCardsUnder = targetCard.cardsUnder ?? [];
  const cardUnder = tuckRaidCard(targetCard, 'public');

  return {
    ...raidCard,
    visibility: 'public',
    isRaided: true,
    raidedCard: targetCard.gameCardId,
    cardsUnder: [...(raidCard.cardsUnder || []), cardUnder, ...targetCardsUnder],
  };
}

export function performRaid(
  _G: GameState,
  field: Field,
  _playerId: string,
  raidCard: CardInstance,
  targetCard: CardInstance,
  targetZone: 'frontLine' | 'energyLine',
  targetCardIndex: number,
) {
  const newUnit = applyRaid(raidCard, targetCard);
  cardStorage.replaceAt(field[targetZone], targetCardIndex, newUnit);
  _G.pendingRaidCardId = '';
  return newUnit;
}

export function extractPrivateGroupChildren(
  G: GameState,
  card: CardInstance,
  targetField: Field,
): CardsUnder[] {
  const extracted: CardsUnder[] = [];
  const keepNonPrivate = (cards: CardsUnder[]): CardsUnder[] =>
    cards.reduce<CardsUnder[]>((kept, child) => {
      if (card.isRaided && card.raidedCard === child.gameCardId) {
        const baseCard = child as CardInstance;
        extracted.push(...extractPrivateGroupChildren(G, baseCard, targetField));
        for (const nested of extractAllCardsUnder(baseCard)) {
          clearTemporaryEffects(G, nested);
          placeCardInSideline(G, targetField, nested, 'under');
        }
        cardStorage.replaceZone(baseCard, 'cardsUnder', []);
        clearTemporaryEffects(G, baseCard);
        placeCardInSideline(G, targetField, baseCard, 'under');
        card.isRaided = false;
        card.raidedCard = undefined;
        return kept;
      }
      cardStorage.replaceZone(child, 'cardsUnder', keepNonPrivate(child.cardsUnder ?? []));
      // Transferring a face-down card does not reveal it, even to its owner.
      if (child.visibility === 'private' || child.visibility === 'hidden') extracted.push(child);
      else kept.push(child);
      return kept;
    }, []);
  cardStorage.replaceZone(card, 'cardsUnder', keepNonPrivate(card.cardsUnder ?? []));
  return extracted;
}

export function placeCardUnderTarget(
  G: GameState,
  card: CardInstance,
  sourceCardId: string | undefined,
  visibility: CardVisibility | undefined,
  privateGroupChildren: CardsUnder[] | undefined,
): void {
  const parentCard = findCardById(G, sourceCardId || '');
  if (!parentCard) return;
  const attachments = cardStorage.ensureAttachments(parentCard);
  const cardsUnderItem: CardsUnder = { ...card, visibility: visibility ?? 'private' };
  clearTemporaryEffects(G, cardsUnderItem);
  cardStorage.insert(attachments, [cardsUnderItem]);
  if (privateGroupChildren?.length) cardStorage.insert(attachments, privateGroupChildren);
}

export function clearTemporaryEffects(G: GameState, card: CardInstance) {
  clearMovedResolvedAttributes(G, card.gameCardId);
  clearResolvedCardEffects(
    G,
    (effect) =>
      effect.targetCardId === card.gameCardId &&
      (effect.type === 'resolvedAbilityGrant' || effect.type === 'resolvedKeywordGrant'),
  );
  card.tempBP = 0;
  card.tempKeywords = {};
  card.tempAbilities = [];
  card.tempEnergyGeneration = 0;
}

function extractAllCardsUnder(card: CardInstance): CardInstance[] {
  if (!card.cardsUnder || card.cardsUnder.length === 0) return [];
  const results: CardInstance[] = [];
  for (const c of card.cardsUnder) {
    const nested = extractAllCardsUnder(c as CardInstance);
    results.push(...nested);
    const cardInstance = c as CardInstance;
    cardInstance.isRaided = false;
    cardInstance.raidedCard = undefined;
    cardStorage.replaceZone(cardInstance, 'cardsUnder', []);
    results.push(cardInstance);
  }
  return results;
}

/**
 * Deferred stack splitting (EX15BT/BLC-4-034 pattern): when a cost-driven
 * departure would dump a host's tucked under-cards, but the host's own in-flight
 * resolution still holds an unexecuted under-card move action, the under-cards ride
 * along on the departed host instead of spilling to the sideline. The container
 * layer already supports cardsUnder outside the field, so under-card move resolves
 * unmodified. Scoped strictly to cost-caused departures; battle and ability
 * removal dump as before.
 */
function getInFlightAbility(G: GameState, card: CardInstance): CardAbility | undefined {
  const active = G.activeResolution;
  if (active?.ability && active.sourceCardId === card.gameCardId) {
    return active.ability;
  }
  const pending = G.pendingAbilities.find((p) => p.sourceCardId === card.gameCardId);
  return pending?.ability;
}

function getUnexecutedAbilityActions(G: GameState, card: CardInstance): EffectAction[] | undefined {
  // Costs pay before the active resolution carries the ability: fall back to the
  // queued pending ability for the same source card. Either way, only the
  // not-yet-executed tail counts.
  const active = G.activeResolution;
  const ability = getInFlightAbility(G, card);
  if (!ability) return undefined;
  if (active?.ability && active.sourceCardId === card.gameCardId) {
    return ability.actions.slice(active.actionIndex ?? 0);
  }
  return ability.actions;
}

function hasPendingDetachAction(actions: EffectAction[], cost?: CardAbility['cost']): boolean {
  return (
    !!cost?.detachFromUnder ||
    actions.some(
      (action) =>
        (action.type === 'moveToZone' && action.sourceZone === 'under') ||
        (action as { type?: string }).type === 'detachFromUnder',
    )
  );
}

function hasPendingRaidBaseDetachAction(actions: EffectAction[]): boolean {
  return actions.some(
    (action) =>
      action.type === 'moveToZone' &&
      action.sourceZone === 'under' &&
      (!!action.detachBase || !!action.restrictions?.returnBaseToHand),
  );
}

function shouldDeferStackSplit(
  G: GameState,
  card: CardInstance,
  zoneChangeCause: ZoneChangeCause | undefined,
): boolean {
  if (zoneChangeCause?.category !== 'cost') return false;
  const ability = getInFlightAbility(G, card);
  const remaining = getUnexecutedAbilityActions(G, card);
  return !!remaining && hasPendingDetachAction(remaining, ability?.cost);
}

function recordDeferredStackSplit(G: GameState, cardId: string): void {
  if (G.activeResolution) {
    const existing = G.activeResolution.deferredStackSplits ?? [];
    if (!existing.includes(cardId)) {
      G.activeResolution.deferredStackSplits = [...existing, cardId];
    }
  }
  const pending =
    G.pendingAbilities.find((p) => p.sourceCardId === cardId) ?? G.pendingAbilities[0];
  if (pending) {
    const existing = pending.deferredStackSplits ?? [];
    if (!existing.includes(cardId)) {
      pending.deferredStackSplits = [...existing, cardId];
    }
  }
}

function extractRaidBaseToSideline(
  G: GameState,
  cardsUnder: CardsUnder[],
  raidedCardId: string,
  targetField: Field,
): CardsUnder[] {
  const keptUnder: CardsUnder[] = [];
  for (const c of cardsUnder) {
    if (c.gameCardId !== raidedCardId) {
      keptUnder.push(c);
      continue;
    }
    for (const n of extractAllCardsUnder(c as CardInstance)) {
      clearTemporaryEffects(G, n);
      placeCardInSideline(G, targetField, n, 'under');
    }
    const baseInstance = c as CardInstance;
    baseInstance.isRaided = false;
    baseInstance.raidedCard = undefined;
    cardStorage.replaceZone(baseInstance, 'cardsUnder', []);
    clearTemporaryEffects(G, baseInstance);
    placeCardInSideline(G, targetField, baseInstance, 'under');
  }
  return keptUnder;
}

function splitDeferredStackRaidBase(G: GameState, card: CardInstance, targetField: Field): void {
  const remaining = getUnexecutedAbilityActions(G, card) ?? [];
  const raidedCardId = card.raidedCard;
  const keepRaidBase = !!raidedCardId && hasPendingRaidBaseDetachAction(remaining);

  if (!keepRaidBase) {
    if (raidedCardId && card.cardsUnder) {
      cardStorage.replaceZone(
        card,
        'cardsUnder',
        extractRaidBaseToSideline(G, card.cardsUnder, raidedCardId, targetField),
      );
    }
    card.isRaided = false;
  }

  if (card.cardsUnder && card.cardsUnder.length > 0) {
    recordDeferredStackSplit(G, card.gameCardId);
  }
}

// The printed replacement applies to the retained Raid base only. A stepped
// top or other attachments still follow ordinary under-card cleanup.
export function removeDepartingRaidBase(
  G: GameState,
  host: CardInstance,
  field: Field,
  baseId: string,
) {
  const base = host.cardsUnder?.find((card) => card.gameCardId === baseId) as
    | CardInstance
    | undefined;
  if (!base || host.raidedCard !== baseId || !host.isRaided) return;
  cardStorage.replaceZone(
    host,
    'cardsUnder',
    host.cardsUnder?.filter((card) => card.gameCardId !== baseId),
  );
  clearRaidBaseLink(host);
  sidelineSplitUnderCards(G, base, field);
  cardStorage.replaceZone(base, 'cardsUnder', []);
  clearRaidBaseLink(base);
  clearTemporaryEffects(G, base);
  cardStorage.insert(field.removal, [setCardVisibilityPublic(base)]);
}

export function handleStackSplitting(
  G: GameState,
  card: CardInstance,
  toZone: string,
  targetField: Field,
  zoneChangeCause?: ZoneChangeCause,
  formerHost?: FormerUnderCardHost,
) {
  const nonFieldZones = ['sidelined', 'removal', 'hand', 'deck', 'life'];
  if (nonFieldZones.includes(toZone) && card.cardsUnder && card.cardsUnder.length > 0) {
    if (
      toZone === 'sidelined' &&
      getAllAbilities(card, G).some(
        (ability) => usesDepartureUnderCards(ability) && !isAbilitySuppressed(card, ability, G),
      )
    )
      return;
    if (shouldDeferStackSplit(G, card, zoneChangeCause)) {
      splitDeferredStackRaidBase(G, card, targetField);
      return;
    }
    sidelineSplitUnderCards(G, card, targetField, formerHost);
    card.isRaided = false;
    cardStorage.replaceZone(card, 'cardsUnder', []);
  }
}

function sidelineSplitUnderCards(
  G: GameState,
  host: CardInstance,
  field: Field,
  formerHost?: FormerUnderCardHost,
  deferred = false,
): void {
  const directUnderCards = new Set(host.cardsUnder?.map((card) => card.gameCardId));
  const split = extractAllCardsUnder(host);
  if (deferred) cardStorage.replaceZone(host, 'cardsUnder', []);
  for (const card of split) {
    // Face-up Raid bases use the ordinary stack cleanup and sideline-entry timing.
    const wasFaceDown = card.visibility === 'private' || card.visibility === 'hidden';
    const movement =
      wasFaceDown && formerHost && directUnderCards.has(card.gameCardId)
        ? captureUnderCardDeparture(G, field, card, formerHost, 'sidelined')
        : undefined;
    if (!deferred) clearTemporaryEffects(G, card);
    placeCardInSideline(G, field, card, 'under', undefined, movement);
  }
}

export function clearStaleRaidBaseOnFieldEntry(card: CardInstance, toZone: string): void {
  if ((toZone === 'frontLine' || toZone === 'energyLine') && !card.isRaided) {
    card.raidedCard = undefined;
  }
}

const NON_FIELD_ZONES = new Set(['sidelined', 'removal', 'hand', 'deck', 'life']);

function collectDeferredHostIds(G: GameState): string[] {
  const current = G.pendingAbilities[0];
  const ids = [
    ...(G.activeResolution?.deferredStackSplits ?? []),
    ...(G.activeResolution?.sourceCardId ? [G.activeResolution.sourceCardId] : []),
    ...(current?.deferredStackSplits ?? []),
    ...(current ? [current.sourceCardId] : []),
  ];
  return [...new Set(ids)];
}

function isDeferredStack(G: GameState, cardId: string): boolean {
  return (
    !!G.activeResolution?.deferredStackSplits?.includes(cardId) ||
    G.pendingAbilities.some((entry) => entry.deferredStackSplits?.includes(cardId)) ||
    hasQueuedDepartureUnderCards(G, cardId)
  );
}

/** Only the latest departure of this retained stack can supply its field identity. */
export function deferredSidelineHost(
  G: GameState,
  cardId: string,
): FormerUnderCardHost | undefined {
  if (!isDeferredStack(G, cardId)) return;
  for (let index = G.turnHistory.events.length - 1; index >= 0; index--) {
    const event = G.turnHistory.events[index];
    if (event.type !== 'sidelined' && event.type !== 'movedToZone') continue;
    if (event.cardId !== cardId) continue;
    if (event.type !== 'sidelined' || !event.cardSnapshot || !event.from) return;
    return {
      hostCardId: cardId,
      hostZone: event.from,
      hostOwnerId: event.playerId,
      hostCardSnapshot: event.cardSnapshot,
    };
  }
}

export function dumpHostUnderCards(
  G: GameState,
  cardId: string,
  immediateHost?: FormerUnderCardHost,
): void {
  const containerInfo = findCardContainer(G, cardId);
  if (!containerInfo || !NON_FIELD_ZONES.has(containerInfo.zone)) return;

  const card = containerInfo.container.find((candidate) => candidate?.gameCardId === cardId);
  if (!card || !card.cardsUnder || card.cardsUnder.length === 0) return;

  const field: Field = getPlayerField(G, containerInfo.playerId);
  const host =
    containerInfo.zone === 'sidelined'
      ? (immediateHost ?? deferredSidelineHost(G, cardId))
      : undefined;
  card.isRaided = false;
  card.raidedCard = undefined;
  sidelineSplitUnderCards(G, card, field, host, true);
}

/**
 * Leftover dump: when a cost or departure recovery kept cardsUnder for a later detach
 * and that resolution ends (min-0 decline, partial detach, or no detach ran),
 * remaining tucked cards become public sideline. Field raid stacks are left
 * alone — only non-field hosts are flushed.
 */
export function flushDeferredStackSplits(G: GameState): void {
  for (const cardId of collectDeferredHostIds(G)) {
    // Another observer/cost resolution can finish before the departure recovery.
    if (hasQueuedDepartureUnderCards(G, cardId, true)) continue;
    dumpHostUnderCards(G, cardId);
  }

  if (G.activeResolution) {
    G.activeResolution.deferredStackSplits = undefined;
  }
  for (const pending of G.pendingAbilities) {
    pending.deferredStackSplits = undefined;
  }
}
