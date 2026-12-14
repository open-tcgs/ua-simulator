import { describe, expect, it } from 'vitest';
import { handleResolvingAttackBlockedTriggers } from './handleResolvingAttackBlockedTriggers';
import {
  createTestAbility,
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../../test/factories';

describe('handleResolvingAttackBlockedTriggers', () => {
  it('queues onAttackBlocked using the saved attacker id if the attacker already left the field', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        createTestAbility({
          id: 'blocked-trigger',
          timing: 'onAttackBlocked',
          actions: [{ type: 'draw', count: 1 }],
        }),
      ],
    });
    const G = createTestGameState();
    G.playerField.sidelined = [attacker];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerCardId: 'attacker',
      blockerCardId: 'blocker',
      targetedPlayer: '1',
    });

    handleResolvingAttackBlockedTriggers(G, '0');

    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'blocked-trigger' }),
        context: expect.objectContaining({
          attackerCardId: 'attacker',
          blockerCardId: 'blocker',
        }),
      }),
    );
    expect(G.combatState.phase).toBe('BATTLE_RESOLUTION');
  });
});
