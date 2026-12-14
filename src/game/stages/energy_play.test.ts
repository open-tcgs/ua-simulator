import { describe, it, expect, beforeEach } from 'vitest';
import { mainStage } from './main';
import { createTestGameState } from '../test/factories';
import { GameState, Events } from '../../types';
import { createTestCard } from '../test/factories';
import { createTestCtx, createTestEvents, TestMoveFn } from '../test/factories';
import { Ctx } from 'boardgame.io';

describe('Energy Play Regression Tests', () => {
  let G: GameState;
  let ctx: Ctx;
  let events: Events;

  beforeEach(() => {
    G = createTestGameState();
    ctx = createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
    });
    events = createTestEvents();
  });

  it('should block playing a 1-cost energy card when player has 0 energy (Player 1)', () => {
    G.playerField.apAvailable = 3;
    G.playerField.energyAvailable = 0;

    const card = createTestCard();
    card.requiredEnergy = 1;
    card.apCost = 1;
    card.gameCardId = 'test-card-p1';
    G.playerField.hand = [card];

    const result = (mainStage.moves?.playToEnergy as TestMoveFn)(
      { G, ctx, events },
      '0',
      'test-card-p1',
    );

    expect(result).toBe('INVALID_MOVE');
    expect(G.playerField.energyLine).not.toContain(card);
  });

  it('should block playing a 1-cost energy card when player has 0 energy (Player 2)', () => {
    ctx.currentPlayer = '1';
    G.playerTwoField.apAvailable = 3;
    G.playerTwoField.energyAvailable = 0;

    const card = createTestCard();
    card.requiredEnergy = 1;
    card.apCost = 1;
    card.gameCardId = 'test-card-p2';
    G.playerTwoField.hand = [card];

    const result = (mainStage.moves?.playToEnergy as TestMoveFn)(
      { G, ctx, events },
      '1',
      'test-card-p2',
    );

    expect(result).toBe('INVALID_MOVE');
    expect(G.playerTwoField.energyLine).not.toContain(card);
  });

  it('should allow playing a 1-cost card when player has sufficient energy', () => {
    G.playerField.apAvailable = 3;
    G.playerField.energyAvailable = 1;
    G.playerField.energyLine = [createTestCard()];

    const card = createTestCard();
    card.requiredEnergy = 1;
    card.apCost = 1;
    card.gameCardId = 'test-card-ok';
    G.playerField.hand = [card];

    const result = (mainStage.moves?.playToEnergy as TestMoveFn)(
      { G, ctx, events },
      '0',
      'test-card-ok',
    );

    expect(result).not.toBe('INVALID_MOVE');
    expect(G.playerField.energyLine).toContainEqual(
      expect.objectContaining({ gameCardId: 'test-card-ok' }),
    );
  });
});
