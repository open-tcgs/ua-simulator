import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type { CardInstance, Card } from '../../types/card/publicTypes';
import type { ApCard } from '../../types/card/apCard';
import { nanoid } from 'nanoid';
import { isActionPointCard, isApCardNumber } from './card-utils';
import { AP_DECK_SIZE } from './deck-size';

export interface DeckAssemblyFailure {
  cardNumber: string;
  quantity: number;
  section: 'main' | 'ap' | 'padding';
  error: unknown;
}

export interface GameReadyDeckResult {
  deck: CardInstance[];
  missingCards: CardInstance[];
  apCards: ApCard[];
}

/** Standard AP line size (see AP_DECK_SIZE in deck validation). Short AP lists
 * are topped up from the deck's own first-listed AP card so games never start
 * on a short AP line. */
export const STANDARD_AP_LINE_SIZE = AP_DECK_SIZE;

/**
 * Creates a game-ready deck from a record of card counts.
 * Uses the caller’s card lookup and shuffles the result.
 */
export function assembleGameReadyDeck(
  cardCounts: Record<string, number>,
  getCard: (cardNumber: string) => CardInstance,
  apCardNumbers?: ReadonlySet<string>,
  reportFailure: (failure: DeckAssemblyFailure) => void = ({ cardNumber, quantity, section, error }) => {
    console.warn(`[DeckUtils] Could not assemble ${quantity} copy/copies of ${cardNumber} in ${section}.`, error);
  },
): GameReadyDeckResult {
  const deck: CardInstance[] = [];
  const missingCards: CardInstance[] = [];
  const apCards: ApCard[] = [];

  for (const [cardNo, count] of Object.entries(cardCounts)) {
    const { instances, missing, ap } = createCardInstances(
      cardNo,
      count,
      getCard,
      Boolean(apCardNumbers?.has(cardNo)),
      reportFailure,
    );
    deck.push(...instances);
    missingCards.push(...missing);
    apCards.push(...ap);
  }

  // Top up short AP lists to the standard line size from the deck's own
  // first-listed AP card. Without this, a short list silently starts the game
  // on a short AP line (setupPlayerField uses apCards verbatim when non-empty).
  if (apCards.length > 0 && apCards.length < STANDARD_AP_LINE_SIZE) {
    const firstApCardNo = apCards[0]?.cardNumber;
    if (firstApCardNo) {
      const { ap } = createCardInstances(
        firstApCardNo,
        STANDARD_AP_LINE_SIZE - apCards.length,
        getCard,
        true,
        reportFailure,
        true,
      );
      apCards.push(...ap);
    }
  }

  // Shuffle the deck
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  return { deck, missingCards, apCards };
}

function createCardInstances(
  cardNo: string,
  count: number,
  getCard: (cardNumber: string) => CardInstance,
  isExplicitAp: boolean,
  reportFailure: (failure: DeckAssemblyFailure) => void,
  isPadding = false,
): { instances: CardInstance[]; missing: CardInstance[]; ap: ApCard[] } {
  const instances: CardInstance[] = [];
  const missing: CardInstance[] = [];
  const ap: ApCard[] = [];

  const isApFallback = isExplicitAp || isApCardNumber(cardNo);
  const failures = new Map<unknown, DeckAssemblyFailure>();
  const section = isPadding ? 'padding' : isApFallback ? 'ap' : 'main';

  for (let i = 0; i < count; i++) {
    try {
      const card = getOrThrowCard(cardNo, getCard);
      if (isActionPointCard(card)) ap.push(createApCard(cardNo, card));
      else instances.push(card);
    } catch (error) {
      recordAssemblyFailure(failures, { cardNumber: cardNo, quantity: 1, section, error });
      if (isApFallback) ap.push(createApCard(cardNo));
      else missing.push(createMissingCard(cardNo));
    }
  }
  for (const failure of failures.values()) reportFailure(failure);
  return { instances, missing, ap };
}

function recordAssemblyFailure(
  failures: Map<unknown, DeckAssemblyFailure>,
  failure: DeckAssemblyFailure,
): void {
  const { error } = failure;
  const key = error instanceof Error
    ? JSON.stringify([error.name, error.message])
    : typeof error === 'string' ? JSON.stringify(error) : error;
  const previous = failures.get(key);
  if (previous) previous.quantity += failure.quantity;
  else failures.set(key, failure);
}

function getOrThrowCard(
  cardNo: string,
  getCard: (cardNumber: string) => CardInstance,
): CardInstance {
  const card = getCard(cardNo);
  if (!card.gameCardId) {
    throw new Error(`Card ${cardNo} is missing gameCardId.`);
  }
  return card;
}

function createMissingCard(cardNo: string): Card {
  return {
    gameCardId: nanoid(),
    cardNumber: cardNo,
    name: `Missing Card (${cardNo})`,
    type: 'character',
    color: 'purple',
    rarity: 'C',
    apCost: 1,
    requiredEnergy: 0,
    energyGeneration: 0,
    power: 0,
    damage: 1,
    canMoveToFrontLine: true,
    restForDuration: 0,
    affinities: '',
    keywords: {},
    tempKeywords: {},
    tempBP: 0,
    abilities: [],
    raidTargets: [],
  };
}

function createApCard(cardNo: string, card?: CardInstance): ApCard {
  if (card) {
    return {
      type: 'AP',
      name: resolveCardDefinition(card).name,
      rarity: 'AP',
      effect: resolveCardDefinition(card).description || 'Action Point',
      isAvailable: false,
      isUsed: false,
      imageSrc: resolveCardDefinition(card).imageSrc,
      cardNumber: cardNo,
      series: resolveCardDefinition(card).series,
    };
  }
  return {
    type: 'AP',
    name: `Action Point (${cardNo})`,
    rarity: 'AP',
    effect: 'Action Point',
    isAvailable: false,
    isUsed: false,
    cardNumber: cardNo,
  };
}
