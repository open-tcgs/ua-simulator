import {
  RegistryProjection,
  bindRegistryProjection,
  withoutRegistryProjection,
} from './cardRegistryTransition';
import type { CardInstance } from '../../types/card/publicTypes';
import type { FieldZone } from '../../types/gameState/field';
import type {
  CardLocation,
  CardRegistryGameState,
  RegistryCard,
} from '../../types/gameState/cardRegistry';
import type { GameState } from '../../types/gameState/state';

type CardBucket = Exclude<CardLocation, { kind: 'attached' }>;

function mapFieldZones<Input, Output>(
  field: Record<FieldZone, Input>,
  map: (cards: Input, zone: FieldZone) => Output,
): Record<FieldZone, Output> {
  return {
    frontLine: map(field.frontLine, 'frontLine'),
    energyLine: map(field.energyLine, 'energyLine'),
    hand: map(field.hand, 'hand'),
    deck: map(field.deck, 'deck'),
    life: map(field.life, 'life'),
    sidelined: map(field.sidelined, 'sidelined'),
    removal: map(field.removal, 'removal'),
  };
}

function bucketPath(location: CardBucket): string {
  switch (location.kind) {
    case 'field':
      return JSON.stringify([location.kind, location.playerId, location.zone]);
    case 'deckWindow':
      return JSON.stringify([location.kind, location.windowId, location.bucket]);
    case 'resolution':
      return 'resolution';
  }
}

export function isCardRegistryGameState(
  G: GameState | CardRegistryGameState,
): G is CardRegistryGameState {
  return 'cardRegistryVersion' in G && G.cardRegistryVersion === 1;
}

type CardsById = CardRegistryGameState['cardsById'];
type CardCopies = NonNullable<CardRegistryGameState['cardCopies']>;
type CardIds = CardRegistryGameState['resolution'];

function mapDeckWindows<Cards, MappedCards, Window extends { cards: Cards; selectedCards: Cards }>(
  windows: Record<string, Window> | undefined,
  map: (cards: Cards, location: CardBucket) => MappedCards,
) {
  if (!windows) return undefined;
  return Object.fromEntries(
    Object.entries(windows).map(([windowId, window]) => [
      windowId,
      {
        ...window,
        cards: map(window.cards, { kind: 'deckWindow', windowId, bucket: 'cards' }),
        selectedCards: map(window.selectedCards, {
          kind: 'deckWindow',
          windowId,
          bucket: 'selectedCards',
        }),
      },
    ]),
  );
}

function encodeCards(
  cards: CardInstance[],
  location: CardLocation,
  path: string,
  cardsById: CardsById,
  cardCopies: CardCopies,
): CardIds {
  // Sparse slots are persisted as null to retain their position in JSON.
  return Array.from(cards, (instance, index) => {
    if (instance == null) return null;
    const address = `${path}/${index}`;
    const { cardsUnder, gameCardId } = instance;
    const entry: RegistryCard = { card: { ...instance, cardsUnder: undefined }, location };
    if (Object.hasOwn(cardsById, gameCardId)) {
      cardCopies[address] = entry;
    } else {
      cardsById[gameCardId] = entry;
    }
    if (cardsUnder !== undefined) {
      entry.card.cardsUnder = encodeCards(
        cardsUnder,
        { kind: 'attached', parentId: gameCardId },
        address,
        cardsById,
        cardCopies,
      );
    }
    return gameCardId;
  });
}

export function normalizeCardRegistry(G: GameState): CardRegistryGameState {
  const cardsById: CardsById = Object.create(null);
  const cardCopies: CardCopies = Object.create(null);
  const encode = (cards: CardInstance[], location: CardBucket) =>
    encodeCards(cards, location, bucketPath(location), cardsById, cardCopies);
  const { activeResolution, playerField, playerTwoField, resolution } = G;

  const first = mapFieldZones(playerField, (cards, zone) =>
    encode(cards, { kind: 'field', playerId: '0', zone }),
  );
  const second = mapFieldZones(playerTwoField, (cards, zone) =>
    encode(cards, { kind: 'field', playerId: '1', zone }),
  );
  const resolving = encode(resolution, { kind: 'resolution' });
  const deckWindows = mapDeckWindows(activeResolution?.deckWindows, encode);

  return {
    ...withoutRegistryProjection(G),
    cardRegistryVersion: 1,
    cardsById,
    playerField: { ...playerField, ...first },
    playerTwoField: { ...playerTwoField, ...second },
    resolution: resolving,
    activeResolution: activeResolution && { ...activeResolution, deckWindows },
    ...(Object.keys(cardCopies).length > 0 && { cardCopies }),
  };
}

function decodeCards(
  ids: CardIds,
  path: string,
  cardsById: CardsById,
  cardCopies?: CardCopies,
  projection?: RegistryProjection,
): CardInstance[] {
  const cards: CardInstance[] = new Array(ids.length);
  ids.forEach((id, index) => {
    if (id === null) return;
    const address = `${path}/${index}`;
    const entry =
      cardCopies?.[address] ?? (Object.hasOwn(cardsById, id) ? cardsById[id] : undefined);
    if (!entry || entry.card.gameCardId !== id) {
      throw new Error(`Invalid card registry reference at ${address}: ${id}`);
    }
    const { cardsUnder } = entry.card;
    cards[index] = {
      ...entry.card,
      cardsUnder: cardsUnder && decodeCards(cardsUnder, address, cardsById, cardCopies, projection),
    };
  });
  projection?.register(cards, ids);
  return cards;
}

export function hydrateCardRegistry(
  G: GameState | CardRegistryGameState,
  projection?: RegistryProjection,
): GameState {
  if (!('cardRegistryVersion' in G)) return G;
  const { cardRegistryVersion, cardsById, cardCopies, ...rest } = G;
  const { activeResolution } = rest;
  if (cardRegistryVersion !== 1) throw new Error('Unsupported card registry version');

  const decode = (ids: CardIds, location: CardBucket) =>
    decodeCards(ids, bucketPath(location), cardsById, cardCopies, projection);
  const legacy: GameState = {
    ...rest,
    playerField: {
      ...rest.playerField,
      ...mapFieldZones(rest.playerField, (ids, zone) =>
        decode(ids, { kind: 'field', playerId: '0', zone }),
      ),
    },
    playerTwoField: {
      ...rest.playerTwoField,
      ...mapFieldZones(rest.playerTwoField, (ids, zone) =>
        decode(ids, { kind: 'field', playerId: '1', zone }),
      ),
    },
    resolution: decode(rest.resolution, { kind: 'resolution' }),
    activeResolution: activeResolution && {
      ...activeResolution,
      deckWindows: mapDeckWindows(activeResolution.deckWindows, decode),
    },
  };
  return projection ? bindRegistryProjection(legacy, projection) : legacy;
}
