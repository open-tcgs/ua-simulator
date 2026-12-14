import { describe, it, expect } from 'vitest';
import { getAttacker } from './getAttacker';
import { createTestGameState, createTestCard } from '../../test/factories';

describe('getAttacker', () => {
  it('returns null if combatState is incomplete', () => {
    const G = createTestGameState();
    G.combatState.attackerId = null;

    expect(getAttacker(G)).toBeNull();
  });

  it('returns the correct attacker card from frontLine', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker-1' });
    G.playerField.frontLine = [attacker];

    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackerIndex = 0;

    const result = getAttacker(G);
    expect(result).toBe(attacker);
  });

  it('returns the correct attacker card from energyLine', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker-2' });
    G.playerField.energyLine = [attacker];

    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'energyLine';
    G.combatState.attackerIndex = 0;

    const result = getAttacker(G);
    expect(result).toBe(attacker);
  });

  it('returns null if index is out of bounds', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [];

    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackerIndex = 0;

    expect(getAttacker(G)).toBeNull();
  });

  it('supports Player 2 as attacker (Symmetry)', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker-p2' });
    G.playerTwoField.frontLine = [attacker];

    G.combatState.attackerId = '1';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackerIndex = 0;

    const result = getAttacker(G);
    expect(result).toBe(attacker);
  });

  it('uses the stable card id when the field index changes during attack resolution', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker-stable' });
    const newlyPlayedCard = createTestCard({ gameCardId: 'newly-played' });
    G.playerField.frontLine = [newlyPlayedCard, attacker];

    G.combatState.attackerId = '0';
    G.combatState.attackerZone = 'frontLine';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerCardId = attacker.gameCardId;

    expect(getAttacker(G)).toBe(attacker);
  });
});
