import { describe, expect, it } from 'vitest';
import { createTestGameState } from '../../test/factories';
import { getTurnPlayerId } from './getTurnPlayerId';

describe('getTurnPlayerId', () => {
  it('prefers explicit triggerContext.turnPlayerId over combat and resolution', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.activeResolution = { turnPlayerId: '0' };
    expect(getTurnPlayerId(G, { turnPlayerId: '1' })).toBe('1');
  });

  it('uses activeResolution when trigger context has no turn', () => {
    const G = createTestGameState();
    G.activeResolution = { turnPlayerId: '1' };
    expect(getTurnPlayerId(G)).toBe('1');
  });

  it('uses combat attacker before any static identity', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '1';
    expect(getTurnPlayerId(G)).toBe('1');
  });

  it('returns undefined instead of G.playerId when no turn is known', () => {
    const G = createTestGameState();
    G.combatState.attackerId = null;
    expect(G.playerId).toBe('0');
    expect(getTurnPlayerId(G)).toBeUndefined();
  });
});
