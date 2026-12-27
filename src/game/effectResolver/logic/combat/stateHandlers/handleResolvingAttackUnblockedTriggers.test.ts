import { describe, expect, it } from 'vitest';
import { triggerAbilities } from '../../triggerAbility';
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
    { restForDuration: 1, suppressed: false, expected: ['unblocked'] },
    { restForDuration: 0, suppressed: false, expected: [] },
    { restForDuration: 1, suppressed: true, expected: [] },
  ])(
    'reads live grants only for the unblocked attacker (rest=$restForDuration, suppressed=$suppressed)',
    ({ restForDuration, suppressed, expected }) => {
      const passive = createTestAbility({
        timing: 'duringYourTurn',
        conditions: [{ type: 'restCheck', operator: '==', value: 1 }],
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
        restForDuration,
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

  it.each([true, false])(
    'rechecks the field provider at the unblocked window (active=%s)',
    (active) => {
      const G = createTestGameState();
      G.playerField.frontLine = [createTestCard({ gameCardId: 'attacker', color: 'yellow' })];
      const provider = createTestCard({
        gameCardId: 'provider',
        restForDuration: active ? 1 : 0,
        abilities: [
          createTestAbility({
            timing: 'continuous',
            conditions: [{ type: 'restCheck', operator: '==', value: 0 }],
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
      });
      G.playerField.energyLine = [provider];
      G.combatState = createTestCombatState({
        attackerIndex: 0,
        attackerId: '0',
        attackerCardId: 'attacker',
        targetedPlayer: '1',
        battleResult: 'notBlocked',
      });

      triggerAbilities(
        G,
        'onAttack',
        { playerId: '0', triggeringCardId: 'attacker' },
        undefined,
        [],
        true,
      );
      expect(G.triggerBuffer).toHaveLength(0);
      provider.restForDuration = active ? 0 : 1;
      handleResolvingAttackUnblockedTriggers(G, '0');

      expect(G.triggerBuffer).toMatchObject(
        active
          ? [
              {
                sourceCardId: 'attacker',
                ability: { id: 'match-from-provider-to-attacker', timing: 'onAttackUnblocked' },
              },
            ]
          : [],
      );
    },
  );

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
