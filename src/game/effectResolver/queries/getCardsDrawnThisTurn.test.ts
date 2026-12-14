import { createTestGameState, createTestTurnHistory } from '../../test/factories';
import { describe, expect, it } from 'vitest';
import { getCardsDrawnThisTurn } from './getCardsDrawnThisTurn';
import { resolveDynamicCount } from './resolveDynamicCount';

describe('getCardsDrawnThisTurn', () => {
  it('sums all draw reasons for the committed recipient and preserves the legacy event count', () => {
    const G = createTestGameState({
      turnHistory: createTestTurnHistory({
        events: [
          { type: 'cardsDrawn', playerId: '0', reason: 'turnStart', count: 1 },
          { type: 'cardsDrawn', playerId: '0', reason: 'extraDraw', count: 1 },
          { type: 'cardsDrawn', playerId: '1', reason: 'ability', count: 4 },
        ],
      }),
    });

    expect(getCardsDrawnThisTurn(G, '0')).toBe(2);
    expect(getCardsDrawnThisTurn(G, '0', 'opponent')).toBe(4);
    expect(getCardsDrawnThisTurn(G, '1', 'opponent')).toBe(2);
    expect(getCardsDrawnThisTurn(G, '0', 'any')).toBe(6);
    expect(
      resolveDynamicCount(G, '1', {
        source: 'historyCheck',
        historyType: 'cardsDrawn',
        baseValue: 0,
        perCount: 1,
      }),
    ).toBe(1);
  });
});
