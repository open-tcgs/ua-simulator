import { describe, expect, it } from 'vitest';
import type { GameState } from '@core-types';
import { createTestGameState } from '../../test/factories';
import { resolveTurnPlayerId } from './resolveTurnPlayerId';

describe('resolveTurnPlayerId', () => {
  const createState = (): GameState => createTestGameState({ playerId: '0' });

  it('prefers an explicit context turnPlayerId', () => {
    const G = createState();
    G.combatState.attackerId = '1';
    expect(
      resolveTurnPlayerId(G, { turnPlayerId: '0', playerId: '1' }, '1'),
    ).toBe('0');
  });

  it('uses the combat attacker while an attack is in progress', () => {
    const G = createState();
    G.combatState.attackerId = '1';
    expect(resolveTurnPlayerId(G, { playerId: '0' }, '0')).toBe('1');
  });

  it('falls back to the ambient resolution turn player outside combat', () => {
    const G = createState();
    G.activeResolution = {
      phase: 'CHECKING_COST',
      sourceCardId: 'source',
      playerId: '1',
      turnPlayerId: '1',
    };
    expect(resolveTurnPlayerId(G, { playerId: '0' }, '0')).toBe('1');
  });

  it('falls back to the acting player with no other evidence', () => {
    const G = createState();
    expect(resolveTurnPlayerId(G, { playerId: '1' }, '1')).toBe('1');
  });

  it('defaults to player 0 when nothing is known', () => {
    const G = createState();
    expect(resolveTurnPlayerId(G, undefined, undefined)).toBe('0');
  });
});
