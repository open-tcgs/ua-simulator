import { describe, it, expect } from 'vitest';
import { recordResolvedBp } from '../../../../attributes/recordResolvedBp';
import { getPower } from '../../../queries/getPower';
import { handleResolvingEndTriggers } from './handleResolvingEndTriggers';
import {
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../../test/factories';

describe('handleResolvingEndTriggers', () => {
  it('advances to COMBAT_END', () => {
    const G = createTestGameState();

    handleResolvingEndTriggers(G, '0');

    expect(G.combatState.phase).toBe('COMBAT_END');
  });

  it('expires battle BP before checking attack-end conditions and preserves turn BP', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      power: 2000,
      abilities: [
        {
          id: 'high-bp-attack-end',
          timing: 'onAttackEnd',
          conditions: [{ type: 'bpMin', value: 4000 }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'win',
    });
    recordResolvedBp(G, {
      targetCardId: 'attacker',
      playerId: '0',
      amount: 2000,
      duration: 'attack',
    });
    recordResolvedBp(G, { targetCardId: 'attacker', playerId: '0', amount: 500, duration: 'turn' });
    expect(getPower(attacker, G)).toBe(4500);

    handleResolvingEndTriggers(G, '0');

    expect(getPower(attacker, G)).toBe(2500);
    expect(G.triggerBuffer).toHaveLength(0);
  });

  it('queues onAttackEnd with causeCardId for attacker', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'notBlocked',
    });

    attacker.abilities = [
      {
        id: 'atk-end-trigger',
        timing: 'onAttackEnd',
        actions: [{ type: 'draw', count: 1 }],
      },
    ];

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        context: expect.objectContaining({
          causeCardId: 'attacker',
        }),
      }),
    );
    expect(G.combatState.phase).toBe('COMBAT_END');
  });

  it('queues granted temp onAttackEnd abilities', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      tempAbilities: [
        {
          id: 'granted-not-blocked-draw',
          timing: 'onAttackEnd',
          conditions: [{ type: 'battleResult', value: 'notBlocked' }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'notBlocked',
    });

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        ability: expect.objectContaining({
          id: 'granted-not-blocked-draw',
        }),
        context: expect.objectContaining({
          battleResult: 'notBlocked',
          causeCardId: 'attacker',
          triggeringCardId: 'attacker',
        }),
      }),
    );
  });

  it('passes blockerCardId when blocker exists in combatState', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'win',
      blockerCardId: 'blocker-card',
    });

    attacker.abilities = [
      {
        id: 'atk-end-trigger',
        timing: 'onAttackEnd',
        actions: [{ type: 'draw', count: 1 }],
      },
    ];

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        context: expect.objectContaining({
          blockerCardId: 'blocker-card',
        }),
      }),
    );
  });

  it('queues field observers using the recorded attacker after that card leaves the field', () => {
    const departedAttacker = createTestCard({
      gameCardId: 'departed-attacker',
      abilities: [
        {
          id: 'departed-attacker-draw',
          timing: 'onAttackEnd',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const observer = createTestCard({
      gameCardId: 'observer',
      abilities: [
        {
          id: 'observe-attack-end',
          timing: 'onAttackEnd',
          conditions: [{ type: 'isNotSource' }],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [observer];
    G.playerField.sidelined = [departedAttacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerCardId: departedAttacker.gameCardId,
      targetedPlayer: '1',
      battleResult: 'notBlocked',
    });

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toEqual([
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'observe-attack-end' }),
        context: expect.objectContaining({
          triggeringCardId: departedAttacker.gameCardId,
          causeCardId: departedAttacker.gameCardId,
          attackerCardId: departedAttacker.gameCardId,
        }),
      }),
    ]);
    expect(G.combatState.phase).toBe('COMBAT_END');
  });

  it('does not queue onAttackEnd when no attack has been recorded', () => {
    const G = createTestGameState();
    G.combatState = createTestCombatState({
      attackerIndex: null,
      attackerId: null,
      targetedPlayer: '1',
    });

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.combatState.phase).toBe('COMBAT_END');
  });

  it('passes battleResult win for blocked attacks', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'win',
    });

    attacker.abilities = [
      {
        id: 'atk-end-trigger',
        timing: 'onAttackEnd',
        actions: [{ type: 'draw', count: 1 }],
      },
    ];

    handleResolvingEndTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        context: expect.objectContaining({
          battleResult: 'win',
        }),
      }),
    );
  });
});
