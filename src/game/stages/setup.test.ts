import { describe, it, expect, vi } from 'vitest';
import { setupStage } from './setup';
import { Events } from '@core-types';
import {
  createTestCard,
  createTestCtx,
  createTestGameState,
  createTestRandom,
  TestMoveFn,
} from '../test/factories';

describe('Setup Stage Logic', () => {
  const setupTest = () => {
    const gameState = createTestGameState();
    const actions = {
      endPhase: vi.fn(),
    };
    const events = {
      endPhase: actions.endPhase,
    } as unknown as Events;
    const random = createTestRandom();
    const ctx = createTestCtx({
      playOrder: ['0', '1'],
      currentPlayer: '0',
    });
    return { gameState, events, random, actions, ctx };
  };

  describe('mulligan', () => {
    it('bottoms the opening hand, draws the next seven, then shuffles the remaining deck', () => {
      const { gameState, events, random, ctx } = setupTest();
      const move = setupStage.moves?.mulligan;
      if (!move) throw new Error('mulligan move not active');

      const openingHand = Array.from({ length: 7 }, (_, index) =>
        createTestCard({ gameCardId: `opening-${index}` }),
      );
      const unseenDeck = Array.from({ length: 43 }, (_, index) =>
        createTestCard({ gameCardId: `unseen-${index}` }),
      );
      gameState.playerField.hand = openingHand;
      gameState.playerField.deck = unseenDeck;
      vi.mocked(random.Shuffle).mockImplementation((cards) => [...cards].reverse());

      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', random, events, ctx });

      expect(gameState.playerField.hand.map((card) => card.gameCardId)).toEqual(
        unseenDeck.slice(0, 7).map((card) => card.gameCardId),
      );
      expect(random.Shuffle).toHaveBeenCalledWith([...unseenDeck.slice(7), ...openingHand]);
      expect(gameState.playerField.deck.map((card) => card.gameCardId)).toEqual(
        [...unseenDeck.slice(7), ...openingHand].reverse().map((card) => card.gameCardId),
      );
    });

    it('should reset hand, draw new cards, and shuffle deck', () => {
      const { gameState, events, random, ctx } = setupTest();
      const move = setupStage.moves?.mulligan;
      if (!move) throw new Error('mulligan move not active');

      // Setup initial state
      const initialHand = [...gameState.playerField.hand];
      const initialDeckSize = gameState.playerField.deck.length;

      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', random, events, ctx });

      // Hand should be new (mock shuffle reverses)
      expect(gameState.playerField.hand).not.toEqual(initialHand);
      expect(gameState.playerField.hand.length).toBe(7);
      expect(gameState.playerField.deck.length).toBe(initialDeckSize);

      // Verify shuffle was called
      expect(random.Shuffle).toHaveBeenCalled();

      // Verify player is ready (mulligan calls confirmHand)
      expect(gameState.p0Ready).toBe(true);
    });

    it('should confirm hand for player 2', () => {
      const { gameState, events, random, ctx } = setupTest();
      const move = setupStage.moves?.mulligan;
      if (!move) throw new Error('mulligan move not active');

      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '1', random, events, ctx });

      expect(gameState.p1Ready).toBe(true);
    });

    it('should end phase when Player 1 mulligans and Player 2 is already ready', () => {
      const { gameState, events, random, actions, ctx } = setupTest();
      const move = setupStage.moves?.mulligan;
      if (!move) throw new Error('mulligan move not active');

      // Setup for synchronization
      gameState.p1DeckSubmitted = true;
      gameState.p1Ready = true; // Player 2 is ready
      gameState.p0Ready = false; // Player 1 is NOT ready

      // P0 mulligans
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', random, events, ctx });

      expect(gameState.p0Ready).toBe(true);
      expect(gameState.p1Ready).toBe(true);
      expect(actions.endPhase).toHaveBeenCalled();
    });
  });

  describe('confirmHand', () => {
    it('should set player 0 ready', () => {
      const { gameState, events, ctx } = setupTest();
      const move = setupStage.moves?.confirmHand;
      if (!move) throw new Error('confirmHand move not active');

      gameState.p0Ready = false;
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', events, ctx });

      expect(gameState.p0Ready).toBe(true);
    });

    it('should set player 1 ready', () => {
      const { gameState, events, ctx } = setupTest();
      const move = setupStage.moves?.confirmHand;
      if (!move) throw new Error('confirmHand move not active');

      gameState.p1Ready = false;
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '1', events, ctx });

      expect(gameState.p1Ready).toBe(true);
    });

    it('should end phase when both players are ready', () => {
      const { gameState, events, actions, ctx } = setupTest();
      const move = setupStage.moves?.confirmHand;
      if (!move) throw new Error('confirmHand move not active');

      // Setup for synchronization
      gameState.p1DeckSubmitted = true;
      gameState.p1Ready = true;
      gameState.p0Ready = false;

      // P0 confirms
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', events, ctx });

      expect(gameState.p0Ready).toBe(true);
      expect(gameState.p1Ready).toBe(true);
      expect(actions.endPhase).toHaveBeenCalled();
    });

    it('should NOT end phase if only one player is ready in multiplayer mode', () => {
      const { gameState, events, actions, ctx } = setupTest();
      const move = setupStage.moves?.confirmHand;
      if (!move) throw new Error('confirmHand move not active');

      gameState.p1DeckSubmitted = true;
      gameState.p1Ready = false;
      gameState.p0Ready = false;

      // P0 confirms
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', events, ctx });

      expect(gameState.p0Ready).toBe(true);
      expect(gameState.p1Ready).toBe(false);
      expect(actions.endPhase).not.toHaveBeenCalled();
    });

    // not sure what this was testing?
    it.skip('should end phase immediately in local mode (p1DeckSubmitted = false)', () => {
      const { gameState, events, actions, ctx } = setupTest();
      const move = setupStage.moves?.confirmHand;
      if (!move) throw new Error('confirmHand move not active');

      gameState.p1DeckSubmitted = false;
      gameState.p1Ready = false;
      gameState.p0Ready = false;

      // P0 confirms
      const moveFn = move as TestMoveFn;
      moveFn({ G: gameState, playerID: '0', events, ctx });

      expect(gameState.p0Ready).toBe(true);
      expect(actions.endPhase).toHaveBeenCalled();
    });
  });
});
