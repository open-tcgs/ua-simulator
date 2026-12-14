import { describe, it, expect, vi, beforeEach } from 'vitest';
import { playPhase } from './play';
import { processStartOfTurn } from '../stages/start';
import { GameState, Events, INVALID_MOVE } from '@core-types';
import { setTurnPhase } from '../turnPhase';
import { createTestCtx, createTestEvents, createTestGameState, TestMoveFn } from '../test/factories';

// Mock dependencies
vi.mock('../stages/start', () => ({
  processStartOfTurn: vi.fn(),
}));

describe('Play Phase', () => {
  let gameState: GameState;
  let events: Events;
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
    turn: 1,
    phase: 'play',
    numPlayers: 2,
  });

  beforeEach(() => {
    gameState = createTestGameState();
    events = createTestEvents();
    vi.clearAllMocks();
  });

  describe('onBegin', () => {
    it('should call processStartOfTurn', () => {
      const onBegin = playPhase.turn?.onBegin;
      if (!onBegin) throw new Error('onBegin not defined');

      const events = createTestEvents();
      onBegin({
        G: gameState,
        ctx,
        events,
        log: { metadata: vi.fn() },
        random: { Die: vi.fn(), Shuffle: vi.fn() },
      } as unknown as Parameters<NonNullable<NonNullable<typeof playPhase.turn>['onBegin']>>[0]);

      expect(processStartOfTurn).toHaveBeenCalledWith({ G: gameState, ctx, events });
    });
  });

  describe('moves.payApDraw', () => {
    let payApDraw: TestMoveFn;

    beforeEach(() => {
      gameState.stage = 'main';
      const registered = playPhase.moves?.payApDraw;
      if (!registered || typeof registered === 'function') {
        throw new Error('Expected a long-form payApDraw move');
      }
      payApDraw = registered.move as TestMoveFn;
    });

    it('should pay 1 AP and draw a card', () => {
      setTurnPhase(gameState, 'draw');
      gameState.playerField.apAvailable = 1;
      gameState.playerField.apLine[0].isAvailable = true;
      gameState.playerField.apLine[0].isUsed = false;
      const initialHandSize = gameState.playerField.hand.length;

      // Execute move
      payApDraw({ G: gameState, ctx, events, playerID: ctx.currentPlayer });

      // Assertions
      expect(gameState.playerField.apAvailable).toBe(0);
      expect(gameState.playerField.apLine[0].isUsed).toBe(true);
      expect(gameState.playerField.hand.length).toBe(initialHandSize + 1);
      expect(gameState.turnHistory.canApDraw).toBe(false);
      expect(gameState.turnPhase).toBe('movement');
    });

    it('should throw error if no AP available', () => {
      // Setup: 0 AP
      gameState.turnHistory.canApDraw = true;
      gameState.playerField.apAvailable = 0;
      gameState.playerField.apLine.forEach((c) => (c.isAvailable = false));

      // Execute move & Assert
      expect(() => payApDraw({ G: gameState, ctx, events, playerID: ctx.currentPlayer })).toThrow(
        'No AP available',
      );
    });

    it('should throw error if AP available but isUsed', () => {
      // Setup: Inconsistent state (1 AP available but card is used)
      gameState.turnHistory.canApDraw = true;
      gameState.playerField.apAvailable = 1;
      gameState.playerField.apLine[0].isAvailable = true;
      gameState.playerField.apLine[0].isUsed = true;

      // Execute move & Assert
      expect(() => payApDraw({ G: gameState, ctx, events, playerID: ctx.currentPlayer })).toThrow(
        'Failed to pay AP',
      );
    });

    it('rejects extra draw during the Movement Phase', () => {
      setTurnPhase(gameState, 'movement');
      gameState.playerField.apAvailable = 1;
      gameState.playerField.apLine[0].isAvailable = true;
      gameState.playerField.apLine[0].isUsed = false;

      expect(() => payApDraw({ G: gameState, ctx, events, playerID: ctx.currentPlayer })).toThrow(
        'Extra draw is not available',
      );
    });
    it('rejects an extra draw request from the other player', () => {
      setTurnPhase(gameState, 'draw');
      expect(payApDraw({ G: gameState, ctx, events, playerID: '1' })).toBe(INVALID_MOVE);
      expect(gameState.turnPhase).toBe('draw');
    });
  });
});
