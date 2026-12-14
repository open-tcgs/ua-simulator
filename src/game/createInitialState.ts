import type { ApCard, Card, CardInstance, Field, GameState } from '@core-types';
import { instantiateCardDefinition } from '../types/card/runtime';
import { setCardsVisibilityForZone } from './visibility';
import { isSleeveUrl } from './sleeve-url';

export const getInitialApLine = (ap2Available: boolean): ApCard[] => [
  {
    type: 'AP',
    name: 'AP 1',
    rarity: 'AP',
    effect: 'Gain 1 AP',
    isAvailable: true,
    isUsed: false,
    imageSrc: 'https://assets.gojosdojo.com/UEX02BT_JJK-3-AP02.webp',
    cardNumber: 'AP-1',
  },
  {
    type: 'AP',
    name: 'AP 2',
    rarity: 'AP',
    effect: 'Gain 2 AP',
    isAvailable: ap2Available,
    isUsed: false,
    imageSrc: 'https://assets.gojosdojo.com/UEX02BT_JJK-3-AP02.webp',
    cardNumber: 'AP-2',
  },
  {
    type: 'AP',
    name: 'AP 3',
    rarity: 'AP',
    effect: 'Gain 3 AP',
    isAvailable: false,
    isUsed: false,
    imageSrc: 'https://assets.gojosdojo.com/UEX02BT_JJK-3-AP02.webp',
    cardNumber: 'AP-3',
  },
];

export function normalField(secondApAvailable: boolean = false): Field {
  return {
    frontLine: [],
    energyLine: [],
    apLine: getInitialApLine(secondApAvailable),
    hand: [],
    deck: [],
    life: [],
    sidelined: [],
    removal: [],
    energyAvailable: 0,
    apAvailable: 0,
  };
}

export interface InitialStateOptions {
  p1DeckSubmitted: boolean;
  p2DeckSubmitted: boolean;
  p1ApCards?: ApCard[];
  p2ApCards?: ApCard[];
  p1HighLow?: 'high' | 'low';
  p1SleeveUrl?: string;
  p2SleeveUrl?: string;
  localMode?: boolean;
  localFirstPlayer?: '0' | '1';
  /** Enables normal turn-order selection for reducer-backed policy benchmarks. */
  benchmarkMode?: boolean;
}

export function instantiateDeck(cards: Card[]): CardInstance[] {
  return cards.map((card) => instantiateCardDefinition(card));
}

function drawOpeningHand(deck: CardInstance[]): CardInstance[] {
  const hand = deck.splice(0, Math.min(7, deck.length));
  setCardsVisibilityForZone(hand, 'hand');
  setCardsVisibilityForZone(deck, 'deck');
  return hand;
}

function setupPlayerField(
  deck: CardInstance[],
  hand: CardInstance[],
  apCards?: ApCard[],
  sleeveUrl?: string,
): Field {
  const field = { ...normalField(), deck, hand };
  if (apCards && apCards.length > 0) {
    field.apLine = apCards;
  }
  if (isSleeveUrl(sleeveUrl)) {
    field.sleeveUrl = sleeveUrl;
  }
  return field;
}

const initialTurnHistory = (): GameState['turnHistory'] => ({
  canApDraw: false,
  canMoveCards: false,
  cardsMovedBetweenLines: [],
  sidelinedThisTurn: false,
  cardsSidelinedByAbility: [],
  opponentSidelinedThisTurn: false,
  attackCount: {},
  attackCountByPlayer: {},
  blockCount: {},
  events: [],
  usedAbilities: [],
  usedNamedAbilities: [],
  handPlayPreventedPlayers: [],
  processedEventCount: 0,
});

const initialCombatState = (): GameState['combatState'] => ({
  attackerId: null,
  attackerIndex: null,
  blockerIndex: null,
  targetedLife: [],
  lifeToTarget: 0,
  targetedPlayer: '',
  snipeTargetIndex: null,
  attackerZone: 'frontLine',
  attackType: 'life',
  phase: 'ATTACK_DECLARATION',
});

/** Takes ownership of both prepared decks and deals the opening hands. */
export function createInitialState(
  deck1: CardInstance[],
  deck2: CardInstance[],
  opts: InitialStateOptions,
): GameState {
  const hand1 = drawOpeningHand(deck1);
  const hand2 = drawOpeningHand(deck2);
  const skipLocalTurnOrder = opts.localMode === true && opts.benchmarkMode !== true;

  return {
    playerField: setupPlayerField(deck1, hand1, opts.p1ApCards, opts.p1SleeveUrl),
    playerTwoField: setupPlayerField(deck2, hand2, opts.p2ApCards, opts.p2SleeveUrl),
    turn: 1,
    phase: 'setup',
    stage: 'setup',
    fieldEffects: [],
    setupComplete: false,
    p0Ready: false,
    p1Ready: false,

    // Pre-Game State
    preGame: {
      p1HighLow: opts.p1HighLow ?? 'high',
      // Local play supplies both decks directly, bypassing submitDeck's normal
      // automatic rolls. Resolve that no-roll mode here so both participants
      // can immediately make their opening-hand decision.
      ...(skipLocalTurnOrder
        ? {
            winner: '0',
            firstPlayer: opts.localFirstPlayer === '1' ? '1' : '0',
            turnOrderConfigured: true,
          }
        : {}),
    },
    p1DeckSubmitted: opts.p1DeckSubmitted,
    p2DeckSubmitted: opts.p2DeckSubmitted,

    playerId: '0',
    playerTwoId: '1',

    combatState: initialCombatState(),
    pendingAbilities: [],
    triggerBuffer: [],
    triggerBufferPlayerId: null,
    lifeTriggerWindows: [],
    lifeTriggerWindowSequence: 0,
    turnHistory: initialTurnHistory(),
    publicReveals: [],
    publicRevealBatchSequence: 0,
    tableFlipToken: 0,
    resolution: [],
  };
}
