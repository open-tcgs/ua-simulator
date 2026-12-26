import { cardStorage } from '../movement/cardStorage';
import { GameState } from '@core-types';
import { StageConfig } from 'boardgame.io';
import { INVALID_MOVE } from 'boardgame.io/core';
import { getPlayerField } from '../effectResolver';
import type { ApCard, Card } from '@core-types';
import { sharedMoves } from './sharedMoves';
import { moves } from '../moves/setup';
import { logger, getDeckSizeError } from '@engine/utils';

type TurnOrderRandom = { D6: () => number };

function rollDistinctTurnOrder(random: TurnOrderRandom): [number, number] {
  let p1Roll = random.D6() + random.D6();
  let p2Roll = random.D6() + random.D6();
  while (p1Roll === p2Roll) {
    p1Roll = random.D6() + random.D6();
    p2Roll = random.D6() + random.D6();
  }
  return [p1Roll, p2Roll];
}

function hasExistingTurnOrder(G: GameState): boolean {
  return Boolean(
    G.preGame?.turnOrderConfigured ||
    G.preGame?.p1Roll !== undefined ||
    G.preGame?.p2Roll !== undefined,
  );
}

/** Roll turn order once setup has both decks, including setupData-preloaded games. */
export function ensureTurnOrderRolls(G: GameState, random: TurnOrderRandom): void {
  if (!G.p1DeckSubmitted || !G.p2DeckSubmitted || hasExistingTurnOrder(G)) return;

  const [p1Roll, p2Roll] = rollDistinctTurnOrder(random);

  moves.rollForTurnOrder(G, G.playerId || '0', p1Roll);
  moves.rollForTurnOrder(G, G.playerTwoId || '1', p2Roll);
}

export const setupStage: StageConfig<GameState> = {
  moves: {
    submitDeck: ({ G, playerID, random }, deck: Card[], apCards?: ApCard[], sleeveUrl?: string) => {
      if (!deck || getDeckSizeError(deck, apCards)) return INVALID_MOVE;

      moves.submitDeck(G, playerID, deck, apCards, sleeveUrl);
      ensureTurnOrderRolls(G, random);
    },
    rollForTurnOrder: ({ G, playerID, random }) => {
      const roll = random.D6() + random.D6();
      moves.rollForTurnOrder(G, playerID, roll);
    },
    chooseTurnOrder: ({ G, playerID }, order: 'first' | 'second') => {
      moves.chooseTurnOrder(G, playerID, order);
    },
    mulligan: ({ G, playerID, random, events }) => {
      const field = getPlayerField(G, playerID);
      const deckWithOpeningHandOnBottom = [...field.deck, ...field.hand];
      moves.mulligan(G, playerID, deckWithOpeningHandOnBottom);
      cardStorage.replaceZone(field, 'deck', random.Shuffle(field.deck));
      const allReady = moves.confirmHand(G, playerID);
      if (allReady) {
        events.endPhase();
      }
    },
    keepHand: ({ G, playerID, events }) => {
      const allReady = moves.confirmHand(G, playerID);
      if (allReady) {
        events.endPhase();
      }
    },
    confirmHand: ({ G, playerID, events }) => {
      const allReady = moves.confirmHand(G, playerID);
      logger.debug(`[confirmHand] allready? ${allReady}`);
      if (allReady) {
        events.endPhase();
      }
    },
    ...sharedMoves,
    placeDebugUnit: ({ G, playerID }: { G: GameState; playerID: string }, unit: Card) => {
      const field = getPlayerField(G, playerID);
      cardStorage.insert(field.frontLine, [unit]);
    },
  },
};
