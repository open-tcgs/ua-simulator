import { describe, it, expect } from 'vitest';
import { handleSnipeTargeting } from './handleSnipeTargeting';
import { createTestGameState, createTestCard } from '../../../../test/factories';

describe('handleSnipeTargeting', () => {
  it('returns WAITING_FOR_INPUT and sets targetUnit to true if no snipe target selected', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.snipeTargetIndex = null;
    const result = handleSnipeTargeting(G, '0');

    expect(G.targetUnit).toBe(true);
    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: '0' });
  });

  it('advances to the unblocked trigger window if snipe target selected and attacker has impact', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-1',
      tempKeywords: {
        impact: { name: 'impact', value: 1 },
      },
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target-1' })];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.snipeTargetIndex = 0;
    G.combatState.targetedPlayer = '1';

    const result = handleSnipeTargeting(G, '0');

    expect(G.targetUnit).toBe(false);
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_UNBLOCKED_TRIGGERS');
    expect(G.combatState.snipeTargetCardId).toBe('target-1');
    expect(G.combatState.blockerCardId).toBe('target-1');
    expect(G.combatState.lifeToTarget).toBe(0);
    expect(result).toBeUndefined();
  });

  it('advances to the unblocked trigger window if snipe target selected and attacker has no impact', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker-1',
      tempKeywords: {},
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.snipeTargetIndex = 0;
    G.combatState.lifeToTarget = 1; // Previously this could incorrectly carry normal damage.

    handleSnipeTargeting(G, '0');

    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_UNBLOCKED_TRIGGERS');
    expect(G.combatState.lifeToTarget).toBe(0);
  });

  it('advances to the unblocked trigger window before the sniped unit can nullify Impact', () => {
    const G = createTestGameState();

    // Attacker setup
    const attacker = createTestCard({
      gameCardId: 'attacker-1',
      tempKeywords: {
        impact: { name: 'impact', value: 1 },
      },
    });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerIndex = 0;
    G.combatState.attackerId = '0';
    G.combatState.lifeToTarget = 1; // Impact 1

    // Defender setup
    const blocker = createTestCard({
      gameCardId: 'blocker-1',
      keywords: {
        nullifyImpact: { name: 'nullifyImpact', value: 1 },
      },
    });
    G.playerTwoField.frontLine = [blocker];

    // Snipe target selected
    G.combatState.attackerId = '0';
    G.combatState.snipeTargetIndex = 0;
    G.combatState.targetedPlayer = '1';

    // Act
    handleSnipeTargeting(G, '0');

    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_UNBLOCKED_TRIGGERS');
    expect(G.combatState.lifeToTarget).toBe(0);
  });
});
