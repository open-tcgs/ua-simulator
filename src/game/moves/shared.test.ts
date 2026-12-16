import { describe, expect, it } from 'vitest';
import { INVALID_MOVE } from '@core-types';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { canPayApDraw, getExtraDrawCost, orchestration } from './shared';

describe('shared move orchestration', () => {
  it('records a paid extra draw and moves the top deck card to hand', () => {
    const G = createTestGameState();
    G.playerField.apAvailable = 1;
    G.playerField.apLine[0].isAvailable = true;
    G.playerField.apLine[0].isUsed = false;
    G.playerField.deck = [createTestCard({ gameCardId: 'drawn-card' })];
    G.turnHistory.canApDraw = true;

    orchestration.payApDraw(G, '0');

    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.apLine[0].isUsed).toBe(true);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('drawn-card');
    expect(G.turnHistory.events).toContainEqual({
      type: 'extraDraw',
      playerId: '0',
      paidAp: true,
    });
    expect(G.turnHistory.events).toContainEqual({
      type: 'cardsDrawn',
      playerId: '0',
      count: 1,
      reason: 'extraDraw',
      drawnCards: [{ name: 'Test Card', baseRequiredEnergy: 0 }],
    });
  });

  it('allows a passive reduction to make extra draw free', () => {
    const G = createTestGameState();
    G.playerField.apAvailable = 0;
    G.playerField.apLine[0].isAvailable = true;
    G.playerField.apLine[0].isUsed = true;
    G.playerField.deck = [createTestCard({ gameCardId: 'free-drawn-card' })];
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 'free-draw-source',
        abilities: [
          createTestAbility({
            id: 'free-extra-draw',
            timing: 'duringYourTurn',
            actions: [{ type: 'reduceExtraDrawCost', amount: 1 }],
          }),
        ],
      }),
    ];
    G.turnHistory.canApDraw = true;

    orchestration.payApDraw(G, '0');

    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.apLine[0].isUsed).toBe(true);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('free-drawn-card');
    expect(G.turnHistory.events).toContainEqual({
      type: 'extraDraw',
      playerId: '0',
      paidAp: false,
    });
    expect(G.turnHistory.events).toContainEqual({
      type: 'cardsDrawn',
      playerId: '0',
      count: 1,
      reason: 'extraDraw',
      drawnCards: [{ name: 'Test Card', baseRequiredEnergy: 0 }],
    });
  });

  it('quotes a live own-turn reduction only for the correct seat without changing state', () => {
    const G = createTestGameState({ turnPlayerId: '1' });
    G.playerTwoField.energyLine = [
      createTestCard({
        gameCardId: 'draw-source',
        abilities: [
          createTestAbility({
            id: 'reduce-draw',
            timing: 'duringYourTurn',
            actions: [{ type: 'reduceExtraDrawCost', amount: 1 }],
          }),
        ],
      }),
    ];
    const before = structuredClone(G);
    expect(getExtraDrawCost(G, '0')).toBe(1);
    expect(getExtraDrawCost(G, '1')).toBe(0);
    expect(G).toEqual(before);

    G.turnPlayerId = '0';
    expect(getExtraDrawCost(G, '1')).toBe(1);
  });

  it('rejects Extra Draw from an empty deck before spending AP', () => {
    const G = createTestGameState();
    G.playerField.apAvailable = 1;
    G.playerField.apLine[0].isAvailable = true;
    G.playerField.deck = [];
    G.turnHistory.canApDraw = true;

    expect(canPayApDraw(G, '0')).toBe(false);
    expect(orchestration.payApDraw(G, '0')).toBe(INVALID_MOVE);

    expect(G.pendingGameEnd).toBeUndefined();
    expect(G.playerField.apAvailable).toBe(1);
    expect(G.turnHistory.events).toEqual([]);
  });
});
