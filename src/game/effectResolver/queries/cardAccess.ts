import { findRegistryMatch, registryFieldZones } from '../../movement/cardRegistryTransition';
import { findLeanCard } from '../../movement/leanCardAccess';
import type { CardInstance, CardInstanceId } from '../../../types/card/publicTypes';
import type { Field, FieldZone } from '../../../types/gameState/field';
import type { GameState } from '../../../types/gameState/state';
import type { CardLocation } from '../../../types/gameState/cardLocation';
import { decisionCardContainer } from './decisionQueryContext';
import { getPlayerField } from './getPlayerField';
import { getLastKnownCardOwner } from './getLastKnownCardOwner';
import { readOwn, rawArrayEntries, rawArrayValues } from './readDraftValue';
import { getCachedZoneHit } from './queryIndexes';

export type CardContainer = {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null;

/** Card access is scoped to the supplied state, including live reducer drafts. */
export interface CardAccess {
  getCard(state: GameState, cardId: CardInstanceId): CardInstance | null;
  getLocation(state: GameState, cardId: CardInstanceId): CardLocation | null;
  getCards(state: GameState, playerId: string, zone: FieldZone): readonly CardInstance[];
  /** Compatibility access for existing field-based queries and movement callers. */
  getFieldCards(field: Field, zone: FieldZone): CardInstance[];
  /** Compatibility access for movement callers that mutate the live container. */
  getContainer(state: GameState, cardId: CardInstanceId): CardContainer;
}

function findIndexedCard(state: GameState, cardId: CardInstanceId) {
  const lean = findLeanCard(state, cardId);
  return lean === undefined ? findRegistryMatch(state, cardId) : lean;
}
export function getCard(state: GameState, cardId: CardInstanceId): CardInstance | null {
  const match = findIndexedCard(state, cardId);
  if (match !== undefined) return match?.container[match.index] ?? null;
  const result = getContainer(state, cardId);
  return result ? result.container.find((card) => card?.gameCardId === cardId) || null : null;
}

function getLocation(state: GameState, cardId: CardInstanceId): CardLocation | null {
  const match = findIndexedCard(state, cardId);
  if (match === null) return null;
  const result = match ?? getContainer(state, cardId);
  if (!result) return null;

  const index = match?.index ?? result.container.findIndex((card) => card?.gameCardId === cardId);
  if (index === -1) return null;

  const { zone, parentCardId } = result;
  const playerId =
    zone === 'resolution' && match ? getResolutionCardOwner(state, cardId) : result.playerId;
  return { playerId, zone, index, ...(parentCardId === undefined ? {} : { parentCardId }) };
}

export function getCards(
  state: GameState,
  playerId: string,
  zone: FieldZone,
): readonly CardInstance[] {
  return getFieldCards(getPlayerField(state, playerId), zone);
}

/** Public facade over the authoritative functions, with immutable method bindings. */
export const cardAccess: Readonly<CardAccess> = Object.freeze({
  getCard,
  getLocation,
  getCards,
  getFieldCards,
  getContainer,
});

/**
 * Safely access cards in a specific field zone without 'as any' casting.
 */
const zoneMap: Record<FieldZone, (f: Field) => CardInstance[]> = {
  frontLine: (f) => f.frontLine,
  energyLine: (f) => f.energyLine,
  sidelined: (f) => f.sidelined,
  hand: (f) => f.hand,
  life: (f) => f.life,
  deck: (f) => f.deck,
  removal: (f) => f.removal,
};

export function isFieldZone(zone: string): zone is FieldZone {
  return Object.prototype.hasOwnProperty.call(zoneMap, zone);
}

export function getFieldCards(field: Field, zone: FieldZone): CardInstance[] {
  if (!isFieldZone(zone)) return [];
  return zoneMap[zone](field) || [];
}

export function getContainer(G: GameState, cardId: CardInstanceId): CardContainer {
  const match = findIndexedCard(G, cardId);
  if (match === undefined) return decisionCardContainer(G, cardId, locateCard);
  if (match === null) return null;
  const { container, zone, parentCardId } = match;
  const playerId = zone === 'resolution' ? getResolutionCardOwner(G, cardId) : match.playerId;
  return { container, zone, playerId, ...(parentCardId !== undefined && { parentCardId }) };
}

function locateCard(G: GameState, cardId: CardInstanceId): CardContainer {
  return (
    findInField(G.playerField, '0', cardId) ||
    findInField(G.playerTwoField, '1', cardId) ||
    findInResolution(G, cardId) ||
    findInDeckWindows(G, cardId) ||
    findInRevealedCards(G, cardId)
  );
}

function findInDeckWindows(G: GameState, cardId: CardInstanceId): CardContainer {
  const deckWindows = G.activeResolution?.deckWindows;
  if (!deckWindows) return null;
  for (const window of Object.values(deckWindows)) {
    if (window.cards?.some((c) => c?.gameCardId === cardId)) {
      return {
        container: window.cards,
        playerId: window.deckOwnerId ?? G.activeResolution?.playerId ?? '0',
        zone: 'deckWindow',
      };
    }
  }
  return null;
}

function getResolutionCardOwner(G: GameState, cardId: CardInstanceId): string {
  const pending =
    G.pendingAbilities.find((p) => p.sourceCardId === cardId) ||
    G.triggerBuffer.find((p) => p.sourceCardId === cardId);
  if (pending?.playerId) return pending.playerId;
  if (G.activeResolution?.sourceCardId === cardId && G.activeResolution.playerId) {
    return G.activeResolution.playerId;
  }
  return getLastKnownCardOwner(G, cardId) || '0';
}

function findInResolution(G: GameState, cardId: CardInstanceId): CardContainer {
  const resolution = G.resolution;
  if (!resolution) return null;

  const card = rawArrayValues<CardInstance>(resolution).find((c) => c?.gameCardId === cardId);
  if (!card) return null;

  return {
    container: resolution,
    playerId: getResolutionCardOwner(G, cardId),
    zone: 'resolution',
  };
}

function findInField(field: Field, playerId: string, cardId: CardInstanceId): CardContainer {
  for (const zone of registryFieldZones) {
    const result = findInZone(field, zone, playerId, cardId);
    if (result) return result;
  }

  return null;
}

function findInZone(
  field: Field,
  zone: FieldZone,
  playerId: string,
  cardId: CardInstanceId,
): CardContainer {
  // Scan the current draft state as plain values, then resolve only the
  // matching container through the live getter so callers can mutate it.
  // Keep the field/zone getter observable; descriptor reads belong only on the
  // nested card/array values, since observed Field wrappers reject descriptors.
  const cards = getFieldCards(field, zone);
  const canContainUnderCards = canContainUnder(zone);
  const cachedHit = getCachedZoneHit(cards, cardId, canContainUnderCards);
  const cachedResult = getCachedZoneResult(cards, playerId, zone, cardId, cachedHit);
  if (cachedResult !== undefined) return cachedResult;

  const rawCards = rawArrayEntries<CardInstance>(cards);
  if (rawCards.some(({ value: c }) => c?.gameCardId === cardId))
    return { container: cards, playerId, zone };

  // Check for cards under characters in the zone
  const under = canContainUnderCards ? findUnderCard(field, zone, rawCards, cardId) : null;
  if (under) return { ...under, playerId };

  return null;
}

function getCachedZoneResult(
  cards: CardInstance[],
  playerId: string,
  zone: FieldZone,
  cardId: CardInstanceId,
  cachedHit: ReturnType<typeof getCachedZoneHit>,
):
  | {
      container: CardInstance[];
      playerId: string;
      zone: string;
      parentCardId?: CardInstanceId;
    }
  | null
  | undefined {
  if (!cachedHit) return cachedHit;
  if (cachedHit.kind === 'direct') return { container: cards, playerId, zone };
  const liveParent = cards[cachedHit.parentIndex];
  if (!liveParent) return undefined;
  const liveContainer = liveParent.cardsUnder;
  if (!liveContainer) {
    throw new Error(
      `Found ${cardId} under ${zone}[${cachedHit.parentIndex}], but its live cardsUnder container is missing`,
    );
  }
  return {
    container: liveContainer,
    playerId,
    zone: 'under',
    parentCardId: cachedHit.parentCardId,
  };
}

function findUnderCard(
  field: Field,
  zone: FieldZone,
  rawCards: Array<{ index: number; value: CardInstance }>,
  cardId: CardInstanceId,
): { container: CardInstance[]; zone: 'under'; parentCardId: CardInstanceId } | null {
  for (const { index, value: parent } of rawCards) {
    const cardsUnder = rawArrayValues<CardInstance>(readOwn<object>(parent, 'cardsUnder'));
    if (cardsUnder.some((c) => c.gameCardId === cardId)) {
      return {
        container: getLiveUnderCardContainer(field, zone, index, cardId),
        zone: 'under',
        // This primitive runtime ID does not need to be drafted.
        parentCardId: parent.gameCardId,
      };
    }
  }
  return null;
}

function canContainUnder(zone: FieldZone): boolean {
  return (
    zone === 'frontLine' || zone === 'energyLine' || zone === 'sidelined' || zone === 'removal'
  );
}

function getLiveUnderCardContainer(
  field: Field,
  zone: FieldZone,
  index: number,
  cardId: CardInstanceId,
): CardInstance[] {
  const liveParent = getFieldCards(field, zone)[index];
  const liveContainer = liveParent?.cardsUnder;
  if (!liveContainer) {
    throw new Error(
      `Found ${cardId} under ${zone}[${index}], but its live cardsUnder container is missing`,
    );
  }
  return liveContainer;
}

function findInRevealedCards(G: GameState, cardId: CardInstanceId): CardContainer {
  const activeResolution = G.activeResolution;
  const revealedCards = activeResolution?.revealedCards;
  if (
    activeResolution &&
    revealedCards &&
    rawArrayValues<CardInstance>(revealedCards).some((c) => c?.gameCardId === cardId)
  ) {
    return {
      container: revealedCards,
      playerId: activeResolution.playerId || '0',
      zone: 'revealed',
    };
  }
  return null;
}
