import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { getOpponentField } from './getOpponentField';

describe('getOpponentField', () => {
  it('should return playerTwoField when playerID matches G.playerId', () => {
    const G = {
      playerId: '0',
      playerField: { id: 'field0' },
      playerTwoField: { id: 'field1' },
    } as unknown as GameState;
    expect(getOpponentField(G, '0')).toBe(G.playerTwoField);
  });

  it('should return playerField when playerID does not match G.playerId', () => {
    const G = {
      playerId: '0',
      playerField: { id: 'field0' },
      playerTwoField: { id: 'field1' },
    } as unknown as GameState;
    expect(getOpponentField(G, '1')).toBe(G.playerField);
  });
});
