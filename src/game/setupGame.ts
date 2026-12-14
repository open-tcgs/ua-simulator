import type { Card, CardInstance, GameState } from '@core-types';
import {
  createInitialState,
  instantiateDeck,
  type InitialStateOptions,
} from './createInitialState';

export interface SetupData extends Omit<
  InitialStateOptions,
  'p1DeckSubmitted' | 'p2DeckSubmitted'
> {
  p1Deck?: CardInstance[];
  p2Deck?: CardInstance[];
  playerOneDeck?: Card[];
  playerTwoDeck?: Card[];
}

export interface DeckDefaults {
  playerOne: () => CardInstance[];
  playerTwo: () => CardInstance[];
}

function buildPlayerOneDeck(defaults: DeckDefaults, data?: SetupData): CardInstance[] {
  if (data?.playerOneDeck) {
    return instantiateDeck(data.playerOneDeck);
  }
  if (data?.p1Deck) {
    return [...data.p1Deck];
  }
  return defaults.playerOne();
}

function buildPlayerTwoDeck(defaults: DeckDefaults, data?: SetupData): CardInstance[] {
  if (data?.p2Deck) {
    return [...data.p2Deck];
  }
  if (data?.playerTwoDeck) {
    return instantiateDeck(data.playerTwoDeck);
  }
  return defaults.playerTwo();
}

function hasSubmittedSetupDeck(data: SetupData | undefined, player: 'one' | 'two'): boolean {
  return player === 'one'
    ? Boolean(data?.p1Deck || data?.playerOneDeck)
    : Boolean(data?.p2Deck || data?.playerTwoDeck);
}

function getDeckSubmissionOptions(data: SetupData | undefined, isLocalMode: boolean) {
  return {
    p1DeckSubmitted: isLocalMode || hasSubmittedSetupDeck(data, 'one'),
    p2DeckSubmitted: isLocalMode || hasSubmittedSetupDeck(data, 'two'),
  };
}

export const setupGame = (defaults: DeckDefaults, setupData?: unknown): GameState => {
  const data = setupData as SetupData | undefined;
  return createInitialState(
    buildPlayerOneDeck(defaults, data),
    buildPlayerTwoDeck(defaults, data),
    {
      ...data,
      ...getDeckSubmissionOptions(data, data?.localMode ?? false),
    },
  );
};
