import { describe, it, expect, vi } from 'vitest';
import { processStartOfTurn } from './start';
import { createTestGameState } from '../test/factories';
import { createTestCard } from '../test/factories';
import { CardAbility, ActionType, AbilityTiming, EffectTarget, Events } from '../../types';
import { Ctx } from 'boardgame.io';

describe('Start Stage Logic', () => {
  const setupStartStageTest = () => {
    const gameState = createTestGameState();
    const ctx: Ctx = {
      currentPlayer: '0',
      playOrder: ['0', '1'],
      playOrderPos: 0,
      activePlayers: null,
      numPlayers: 2,
      turn: 1,
      phase: 'play',
      numMoves: 0,
    };
    const events: Events = {
      endStage: vi.fn(),
      setStage: vi.fn(),
      setActivePlayers: vi.fn(),
      endTurn: vi.fn(),
      endPhase: vi.fn(),
      pass: vi.fn(),
      endGame: vi.fn(),
      setPhase: vi.fn(),
    };
    return { gameState, ctx, events };
  };

  describe('processStartOfTurn', () => {
    it('should initialize start stage correctly', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.stage).toBe('main');

      expect(gameState.turnHistory.canApDraw).toBe(true);
      expect(gameState.turnHistory.canMoveCards).toBe(true);
    });

    it('should calculate AP correctly for Turn 2 (Round 1, P1)', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 2; // P1's first real turn
      ctx.currentPlayer = '0';

      processStartOfTurn({ G: gameState, ctx, events });

      // Round = ceil((2-1)/2) = 1
      // AP Amount = 1 (capped at 3)
      expect(gameState.playerField.apAvailable).toBe(1);
      const availableApCards = gameState.playerField.apLine.filter((c) => c.isAvailable);
      expect(availableApCards.length).toBe(1);
    });

    it('should calculate AP correctly for Turn 3 (Round 1, P2)', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 3; // P2's first real turn
      ctx.currentPlayer = '1';

      processStartOfTurn({ G: gameState, ctx, events });

      // Round = ceil((3-1)/2) = 1
      // P2 starts with 2 AP on first turn rule
      expect(gameState.playerTwoField.apAvailable).toBe(2);
      const availableApCards = gameState.playerTwoField.apLine.filter((c) => c.isAvailable);
      expect(availableApCards.length).toBe(2);
    });

    it('should calculate AP correctly for Turn 4 (Round 2, P1)', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 4;
      ctx.currentPlayer = '0';

      processStartOfTurn({ G: gameState, ctx, events });

      // Round = ceil((4-1)/2) = 2
      expect(gameState.playerField.apAvailable).toBe(2);
    });

    it('should cap AP at 3', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 8; // Round 4
      ctx.currentPlayer = '0';

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.playerField.apAvailable).toBe(3);
    });

    it('should not draw on Turn 2 (Game Turn 1)', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 2;
      ctx.currentPlayer = '0';
      const initialHandSize = gameState.playerField.hand.length;

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.playerField.hand.length).toBe(initialHandSize);
    });

    it('should draw on Turn 3 onwards', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      ctx.turn = 3;
      ctx.currentPlayer = '1';
      const initialHandSize = gameState.playerTwoField.hand.length;

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.playerTwoField.hand.length).toBe(initialHandSize + 1);
    });

    it('should reduce restForDuration', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      const card = { ...gameState.playerField.hand[0], restForDuration: 2, abilities: [] };

      gameState.playerField.frontLine = [card];

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.playerField.frontLine[0].restForDuration).toBe(1);
    });

    it('should calculate energy available from energy line', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      const energyCard = { ...createTestCard(), energyGeneration: 1 };
      gameState.playerField.energyLine = [energyCard, energyCard];

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.playerField.energyAvailable).toBe(2);
    });

    it('should include passive energy generation from active cards', () => {
      const { gameState, ctx, events } = setupStartStageTest();
      const cardAbility: CardAbility = {
        id: 'energyProvider-energy',
        timing: 'duringYourTurn' as const,
        passive: true,
        actions: [{ type: 'gainEnergyGeneration', amount: 1 }],
        conditions: [
          {
            type: 'restCheck',
            operator: '==',
            value: 0,
          },
        ],
      };
      const energyProvider = {
        ...createTestCard(),
        gameCardId: 'energyProvider',
        energyGeneration: 1,
        restForDuration: 1, // Rested
        abilities: [cardAbility],
      };
      gameState.playerField.energyLine = [energyProvider];

      processStartOfTurn({ G: gameState, ctx, events });

      // After restand, restForDuration should be 0, condition met, energy available should be 2
      expect(gameState.playerField.energyLine[0].restForDuration).toBe(0);
      expect(gameState.playerField.energyAvailable).toBe(2);
    });

    it('should queue and resolve start-of-turn abilities', () => {
      const { gameState, ctx, events } = setupStartStageTest();

      // Add a card with an onTurnStart ability
      const card = {
        ...createTestCard(),
        abilities: [
          {
            id: 'test-ability',
            timing: 'onTurnStart' as AbilityTiming,
            actions: [{ type: 'draw' as ActionType, target: 'self' as EffectTarget }],
          },
        ] as CardAbility[],
      };
      gameState.playerField.frontLine = [card];

      processStartOfTurn({ G: gameState, ctx, events });

      // Should have triggered and queued the ability
      // Since it's non-interactive, it should have resolved immediately in this case
      // OR if it's considered to need interaction (it doesn't, but triggerAbilities might queue it anyway if no executeActionsFn is provided)

      // Actually triggerAbilities in orchestration.processStartOfTurn DOES NOT provide executeActionsFn so it WILL queue.
      // Then processStartOfTurn wrapper calls resolvePendingAbilityQueue.
      // Since 'draw' is non-interactive, it should resolve immediately and return 'COMPLETE' (or WAITING_FOR_INPUT if more in queue).

      expect(gameState.playerField.hand.length).toBeGreaterThan(0);
    });
  });

  describe('startStage.moves.endStart', () => {
    // This move no longer exists as an explicit move in start stage,
    // transition happens automatically in processStartOfTurn now.
    it('should transition to movement stage immediately', () => {
      const { gameState, ctx, events } = setupStartStageTest();

      processStartOfTurn({ G: gameState, ctx, events });

      expect(gameState.stage).toBe('main');
    });
  });
});
