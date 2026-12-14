import { GameState } from '@core-types';
import { describe, it, expect } from 'vitest';
import { getPlayerField } from './getPlayerField';

describe('getPlayerField', () => {
  it('should return playerField when playerID matches G.playerId', () => {
    const G = {
      playerId: '0',
      playerField: { id: 'field0' },
      playerTwoField: { id: 'field1' },
    } as unknown as GameState;
    expect(getPlayerField(G, '0')).toBe(G.playerField);
  });

  it('should return playerTwoField when playerID does not match G.playerId', () => {
    const G = {
      playerId: '0',
      playerField: { id: 'field0' },
      playerTwoField: { id: 'field1' },
    } as unknown as GameState;
    expect(getPlayerField(G, '1')).toBe(G.playerTwoField);
  });
});
