import { decisionCardContainer } from './decisionQueryContext';
import { CardInstance, CardInstanceId, Field, FieldZone, GameState } from '@core-types';
import { getZoneCards } from './getZoneCards';
import { getLastKnownCardOwner } from './getLastKnownCardOwner';
import { readOwn, rawArrayEntries, rawArrayValues } from './readDraftValue';
import { getCachedZoneHit } from './queryIndexes';
export type FindCardContainerResults = ReturnType<typeof findCardContainer>;

const FIELD_ZONES: readonly FieldZone[] = [
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'sidelined',
  'removal',
  'life',
];

export function findCardContainer(
  G: GameState,
  cardId: CardInstanceId,
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
  return decisionCardContainer(G, cardId, locateCard);
}

function locateCard(G: GameState, cardId: CardInstanceId): FindCardContainerResults {
  return (
    findInField(G.playerField, '0', cardId) ||
    findInField(G.playerTwoField, '1', cardId) ||
    findInResolution(G, cardId) ||
    findInDeckWindows(G, cardId) ||
    findInRevealedCards(G, cardId)
  );
}

function findInDeckWindows(
  G: GameState,
  cardId: CardInstanceId,
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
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

function findInResolution(
  G: GameState,
  cardId: CardInstanceId,
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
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

function findInField(
  field: Field,
  playerId: string,
  cardId: CardInstanceId,
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
  for (const zone of FIELD_ZONES) {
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
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
  // Scan the current draft state as plain values, then resolve only the
  // matching container through the live getter so callers can mutate it.
  // Keep the field/zone getter observable; descriptor reads belong only on the
  // nested card/array values, since observed Field wrappers reject descriptors.
  const cards = getZoneCards(field, zone);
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
  const liveParent = getZoneCards(field, zone)[index];
  const liveContainer = liveParent?.cardsUnder;
  if (!liveContainer) {
    throw new Error(
      `Found ${cardId} under ${zone}[${index}], but its live cardsUnder container is missing`,
    );
  }
  return liveContainer;
}

function findInRevealedCards(
  G: GameState,
  cardId: CardInstanceId,
): {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
} | null {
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
