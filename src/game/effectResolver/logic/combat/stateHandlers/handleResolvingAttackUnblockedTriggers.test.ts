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

  it.each([
    { suppressed: false, expected: ['unblocked'] },
    { suppressed: true, expected: [] },
  ])(
    'reads live grants only for the unblocked attacker (suppressed=$suppressed)',
    ({ suppressed, expected }) => {
      const passive = createTestAbility({
        timing: 'duringYourTurn',
        actions: [
          {
            type: 'gainAbility',
            target: 'self',
            grantedAbility: createTestAbility({
              id: 'unblocked',
              timing: 'onAttackUnblocked',
              actions: [{ type: 'draw', count: 1 }],
            }),
          },
          {
            type: 'gainAbility',
            target: 'self',
            grantedAbility: createTestAbility({
              id: 'declaration',
              timing: 'onAttack',
              actions: [{ type: 'draw', count: 1 }],
            }),
          },
        ],
      });
      const attacker = createTestCard({
        gameCardId: 'attacker',
        abilities: [passive],
        abilitiesSuppressed: suppressed,
      });
      const G = createTestGameState();
      G.playerField.frontLine = [
        attacker,
        createTestCard({ gameCardId: 'ally', abilities: [passive] }),
      ];
      G.combatState = createTestCombatState({
        attackerIndex: 0,
        attackerId: '0',
        attackerCardId: 'attacker',
        targetedPlayer: '1',
        battleResult: 'notBlocked',
      });

      handleResolvingAttackUnblockedTriggers(G, '0');

      expect(G.triggerBuffer.map((entry) => entry.ability.id)).toEqual(expected);
      expect(attacker.tempAbilities ?? []).toEqual([]);
    },
  );

  it('applies a field grant only to a matching unblocked attacker', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: 'attacker', color: 'yellow' })];
    G.playerField.energyLine = [
      createTestCard({
        gameCardId: 'provider',
        abilities: [
          createTestAbility({
            timing: 'continuous',
            actions: [
              {
                type: 'gainAbility',
                target: 'all',
                restrictions: { color: ['yellow'], targetField: 'self' },
                grantedAbility: createTestAbility({
                  id: 'match',
                  timing: 'onAttackUnblocked',
                  actions: [{ type: 'draw', count: 1 }],
                }),
              },
              {
                type: 'gainAbility',
                target: 'all',
                restrictions: { color: ['red'], targetField: 'self' },
                grantedAbility: createTestAbility({
                  id: 'mismatch',
                  timing: 'onAttackUnblocked',
                  actions: [{ type: 'draw', count: 1 }],
                }),
              },
            ],
          }),
        ],
      }),
    ];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      attackerCardId: 'attacker',
      targetedPlayer: '1',
      battleResult: 'notBlocked',
    });

    handleResolvingAttackUnblockedTriggers(G, '0');

    expect(G.triggerBuffer).toMatchObject([
      {
        sourceCardId: 'attacker',
        ability: { id: 'match-from-provider-to-attacker', timing: 'onAttackUnblocked' },
      },
    ]);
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
