import { cardStorage } from '../movement/cardStorage';
import { CardInstance, GameState } from '@core-types';
import { getPlayerField } from '../effectResolver';
import { calculateTurnOrderWinner } from '../atoms';
import { logger } from '@engine/utils';
import { setCardsVisibilityForZone } from '../visibility';
import { isSleeveUrl } from '../sleeve-url';

export const moves = {
  submitDeck: (
    G: GameState,
    playerID: string,
    deck: CardInstance[],
    apCards?: import('@core-types').ApCard[],
    sleeveUrl?: string,
  ) => {
    const field = getPlayerField(G, playerID);

    // Set deck
    cardStorage.replaceZone(field, 'deck', [...deck]);
    setCardsVisibilityForZone(field.deck, 'deck');

    if (apCards && apCards.length > 0) {
      field.apLine = apCards;
    }

    if (isSleeveUrl(sleeveUrl)) {
      field.sleeveUrl = sleeveUrl;
    }

    // Draw initial hand (7 cards)
    cardStorage.replaceZone(field, 'hand', cardStorage.remove(field.deck, 0, 7));
    setCardsVisibilityForZone(field.hand, 'hand');
    setCardsVisibilityForZone(field.deck, 'deck');

    if (playerID === G.playerId) G.p1DeckSubmitted = true;
    else G.p2DeckSubmitted = true;
  },

  rollForTurnOrder: (G: GameState, playerID: string, roll: number) => {
    if (!G.preGame) G.preGame = { p1HighLow: 'high' };

    const isP1 = playerID === (G.playerId || '0');
    const hasRolled = isP1 ? !!G.preGame.p1Roll : !!G.preGame.p2Roll;
    if (hasRolled) return;

    if (isP1) G.preGame.p1Roll = roll;
    else G.preGame.p2Roll = roll;

    const { p1Roll, p2Roll } = G.preGame;
    if (p1Roll && p2Roll) {
      G.preGame.winner = calculateTurnOrderWinner(
        p1Roll,
        p2Roll,
        'high',
        G.playerId || '0',
        G.playerTwoId || '1',
      );
    }
  },

  chooseTurnOrder: (G: GameState, playerID: string, order: 'first' | 'second') => {
    if (!G.preGame) return;
    if (G.preGame.turnOrderConfigured) return;
    if (G.preGame.winner !== playerID) return;

    const winnerIsP1 = G.preGame.winner === G.playerId;

    if (order === 'first') {
      G.preGame.firstPlayer = G.preGame.winner;
    } else {
      G.preGame.firstPlayer = winnerIsP1 ? G.playerTwoId : G.playerId;
    }

    G.preGame.turnOrderConfigured = true;
  },

  mulligan: (G: GameState, playerID: string, shuffledDeck: CardInstance[]): void => {
    const field = getPlayerField(G, playerID);
    cardStorage.replaceZone(field, 'deck', shuffledDeck);
    setCardsVisibilityForZone(field.deck, 'deck');
    cardStorage.replaceZone(field, 'hand', cardStorage.remove(field.deck, 0, 7));
    setCardsVisibilityForZone(field.hand, 'hand');
    setCardsVisibilityForZone(field.deck, 'deck');
  },

  confirmHand: (G: GameState, playerID: string) => {
    const isPlayerOne = playerID === G.playerId;
    const isPlayerTwo = playerID === G.playerTwoId;
    if (isPlayerOne) {
      G.p0Ready = true;
    }
    if (isPlayerTwo) {
      G.p1Ready = true;
    }

    logger.debug('confirmHand', {
      isPlayerOne,
      isPlayerTwo,
      p0Ready: G.p0Ready,
      p1Ready: G.p1Ready,
      check: G.p0Ready && G.p1Ready,
    });

    return G.p0Ready && G.p1Ready;
  },
};
