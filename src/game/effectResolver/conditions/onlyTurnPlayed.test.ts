import { describe, it, expect } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { onlyTurnPlayedHandler } from './onlyTurnPlayed';
import type { TurnHistory } from '../../../types/gameState';

describe('onlyTurnPlayedHandler', () => {
  it('should return true if the card was played this turn', () => {
    const G = createTestGameState({
      turnHistory: {
        events: [
          {
            type: 'playedCard',
            cardId: 'source-id',
            zone: 'frontLine',
            playerId: '0',
            cardType: 'character',
          },
        ],
      } as unknown as TurnHistory,
    });

    expect(onlyTurnPlayedHandler(G, { type: 'onlyTurnPlayed' }, 'source-id', '0')).toBe(true);
  });

  it('should return false if the card was not played this turn', () => {
    const G = createTestGameState({
      turnHistory: {
        events: [
          {
            type: 'playedCard',
            cardId: 'other-id',
            zone: 'frontLine',
            playerId: '0',
            cardType: 'character',
          },
        ],
      } as unknown as TurnHistory,
    });

    expect(onlyTurnPlayedHandler(G, { type: 'onlyTurnPlayed' }, 'source-id', '0')).toBe(false);
  });

  it('should return false if there are no events', () => {
    const G = createTestGameState();
    expect(onlyTurnPlayedHandler(G, { type: 'onlyTurnPlayed' }, 'source-id', '0')).toBe(false);
  });
});
