import { describe, expect, it } from 'vitest';
import { handleResolvingAttackUnblockedTriggers } from './handleResolvingAttackUnblockedTriggers';
import {
  createTestAbility,
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../../test/factories';

describe('handleResolvingAttackUnblockedTriggers', () => {
  it('queues the unblocked attack window before damage resolution', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        createTestAbility({
          id: 'unblocked-trigger',
          timing: 'onAttackUnblocked',
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerCardId: 'attacker',
      targetedPlayer: '1',
      battleResult: 'notBlocked',
    });

    handleResolvingAttackUnblockedTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'unblocked-trigger' }),
        context: expect.objectContaining({
          attackerCardId: 'attacker',
          causeCardId: 'attacker',
          battleResult: 'notBlocked',
        }),
      }),
    );
    expect(G.combatState.phase).toBe('UNBLOCKED_LIFE_TARGETING');
  });

  it('resumes Snipe at battle resolution after its unblocked window', () => {
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackType: 'snipe',
      blockerCardId: 'target',
      targetedPlayer: '1',
    });

    handleResolvingAttackUnblockedTriggers(G, '0');

    expect(G.combatState.phase).toBe('BATTLE_RESOLUTION');
  });
});
