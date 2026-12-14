import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../test/factories';
import { moves } from './setup';

describe('setup moves', () => {
  describe('submitDeck', () => {
    it('sets deck and draws initial hand of 7', () => {
      const G = createTestGameState();
      const deck = Array.from({ length: 10 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));

      moves.submitDeck(G, '0', deck);

      expect(G.playerField.deck).toHaveLength(3);
      expect(G.playerField.hand).toHaveLength(7);
      expect(G.playerField.hand.every((card) => card.visibility === 'private')).toBe(true);
      expect(G.playerField.deck.every((card) => card.visibility === 'hidden')).toBe(true);
      expect(G.p1DeckSubmitted).toBe(true);
    });

    it('sets p2DeckSubmitted for player 1', () => {
      const G = createTestGameState();
      const deck = Array.from({ length: 10 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));

      moves.submitDeck(G, '1', deck);

      expect(G.p2DeckSubmitted).toBe(true);
    });
  });

  describe('rollForTurnOrder', () => {
    it('sets rolls and determines winner (high wins)', () => {
      const G = createTestGameState();
      G.preGame = { p1HighLow: 'high' };

      moves.rollForTurnOrder(G, '0', 5);
      expect(G.preGame.p1Roll).toBe(5);

      moves.rollForTurnOrder(G, '1', 3);
      expect(G.preGame.p2Roll).toBe(3);
      expect(G.preGame.winner).toBe('0');
    });

    it('always awards first move to the higher roll', () => {
      const G = createTestGameState();
      G.preGame = { p1HighLow: 'low' };

      moves.rollForTurnOrder(G, '0', 2);
      moves.rollForTurnOrder(G, '1', 4);

      expect(G.preGame.winner).toBe('1');
    });

    it('prevents double-roll', () => {
      const G = createTestGameState();
      G.preGame = { p1HighLow: 'high', p1Roll: 5 };

      moves.rollForTurnOrder(G, '0', 6);
      expect(G.preGame.p1Roll).toBe(5);
    });
  });

  describe('chooseTurnOrder', () => {
    it('sets firstPlayer and configuration flag (first)', () => {
      const G = createTestGameState();
      G.preGame = { winner: '0', p1HighLow: 'high' };
      G.playerId = '0';
      G.playerTwoId = '1';

      moves.chooseTurnOrder(G, '0', 'first');

      expect(G.preGame.firstPlayer).toBe('0');
      expect(G.preGame.turnOrderConfigured).toBe(true);
    });

    it('sets firstPlayer to other player (second)', () => {
      const G = createTestGameState();
      G.preGame = { winner: '0', p1HighLow: 'high' };
      G.playerId = '0';
      G.playerTwoId = '1';

      moves.chooseTurnOrder(G, '0', 'second');

      expect(G.preGame.firstPlayer).toBe('1');
    });

    it('does nothing if called by non-winner', () => {
      const G = createTestGameState();
      G.preGame = { winner: '0', p1HighLow: 'high' };

      moves.chooseTurnOrder(G, '1', 'first');

      expect(G.preGame.firstPlayer).toBeUndefined();
    });
  });

  describe('mulligan', () => {
    it('replaces hand with 7 new cards from shuffled deck', () => {
      const G = createTestGameState();
      const deck = Array.from({ length: 15 }, (_, i) => createTestCard({ gameCardId: `new${i}` }));

      moves.mulligan(G, '0', deck);

      expect(G.playerField.hand).toHaveLength(7);
      expect(G.playerField.hand[0].gameCardId).toBe('new0');
      expect(G.playerField.deck).toHaveLength(8);
      expect(G.playerField.hand.every((card) => card.visibility === 'private')).toBe(true);
      expect(G.playerField.deck.every((card) => card.visibility === 'hidden')).toBe(true);
    });
  });

  describe('confirmHand', () => {
    it('sets readiness and returns status', () => {
      const G = createTestGameState();
      G.p1DeckSubmitted = true;
      G.p2DeckSubmitted = true;

      const r1 = moves.confirmHand(G, '0');
      expect(G.p0Ready).toBe(true);
      expect(r1).toBe(false);

      const r2 = moves.confirmHand(G, '1');
      expect(G.p1Ready).toBe(true);
      expect(r2).toBe(true);
    });

    it('returns true only when both players are ready', () => {
      const G = createTestGameState();
      G.p0Ready = false;
      G.p1Ready = false;
      G.p1DeckSubmitted = true;
      G.p2DeckSubmitted = true;

      // P1 ready, P2 not ready
      const r1 = moves.confirmHand(G, '0');
      expect(G.p0Ready).toBe(true);
      expect(G.p1Ready).toBe(false);
      expect(r1).toBe(false);

      // P2 ready, P1 ready -> true
      const r2 = moves.confirmHand(G, '1');
      expect(G.p1Ready).toBe(true);
      expect(r2).toBe(true);
    });

    it('returns false for single player readiness even if p1DeckSubmitted is false (Regression)', () => {
      const G = createTestGameState();
      G.p0Ready = false;
      G.p1Ready = false;
      G.p1DeckSubmitted = false;
      G.p2DeckSubmitted = true;

      const result = moves.confirmHand(G, '0');
      expect(G.p0Ready).toBe(true);
      expect(result).toBe(false); // Bug was it returned true here
    });

    it("handles Player 2 ('1') confirming first", () => {
      const G = createTestGameState();
      G.p0Ready = false;
      G.p1Ready = false;

      const r1 = moves.confirmHand(G, '1');
      expect(G.p1Ready).toBe(true);
      expect(G.p0Ready).toBe(false);
      expect(r1).toBe(false);

      const r2 = moves.confirmHand(G, '0');
      expect(G.p0Ready).toBe(true);
      expect(r2).toBe(true);
    });
  });
});
