import { CardAbility, GameState } from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { resolveEffect } from './resolveEffect';
import { createTestCard, createTestField, createTestGameState } from '../../test/factories';
import { resolveDirectDamagePacketChoice } from './damagePacket';
import { resolvePendingAbilityQueue } from './pendingAbility/resolvePendingAbilityQueue';
import { executeActions } from '../execute';
import { executeActionStep } from './confirmAbilityTargets/executeActionStep';

describe('resolveEffect', () => {
  it('waits for exactly the selected opposing Life cards before resolving multi-damage', () => {
    const G = createTestGameState({
      playerField: createTestField({
        life: ['a', 'b', 'c', 'd'].map((gameCardId) => createTestCard({ gameCardId })),
      }),
    });
    const ability: CardAbility = {
      id: 'damage-two',
      timing: 'onPlayed',
      actions: [{ type: 'dealDamage', count: 2 }],
    };
    expect(resolveEffect(G, ability, 'source', '1')).toBe(true);
    expect(G.activeResolution?.validTargets).toEqual(['a', 'b', 'c', 'd']);
    const pending = G.pendingAbilities[0];
    for (const targets of [[], ['b'], ['b', 'b'], ['b', 'missing'], ['a', 'b', 'c']]) {
      G.activeResolution!.targets = targets;
      expect(executeActionStep(G, pending)).toEqual({ status: 'INVALID' });
      expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['a', 'b', 'c', 'd']);
    }
    G.activeResolution!.targets = ['d', 'b'];
    expect(executeActionStep(G, pending)).toMatchObject({ status: 'CONTINUE', initialCount: 2 });
    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['a', 'c']);
  });

  const createInitialState = (): GameState =>
    createTestGameState({
      turnHistory: {
        usedAbilities: [],
        usedNamedAbilities: [],
        processedEventCount: 0,
        canApDraw: false,
        canMoveCards: false,
        sidelinedThisTurn: false,
        cardsSidelinedByAbility: [],
        opponentSidelinedThisTurn: false,
        attackCount: {},
        blockCount: {},
        events: [],
      },
      playerId: '0',
    });

  it('should call executeActionsFn if provided', () => {
    const G = createInitialState();
    const ability: CardAbility = { id: 'a1', timing: 'onPlayed', actions: [] };
    const executeActions = vi.fn();
    resolveEffect(G, ability, 's1', '0', false, { executeActions });
    expect(executeActions).toHaveBeenCalled();
  });

  it('should return false if preamble fails', () => {
    const G = createInitialState();
    const ability: CardAbility = { id: 'a1', timing: 'onPlayed', oncePerTurn: true, actions: [] };
    G.turnHistory.usedAbilities = ['a1'];
    const result = resolveEffect(G, ability, 's1', '0');
    expect(result).toBe(false);
  });

  it.each([true, false])(
    'retains direct damage and its draw with an executor context: %s',
    (withContext) => {
      const provider = createTestCard({
        gameCardId: 'replacementActor-provider',
        abilities: [
          {
            id: 'replacementActor-replacement',
            timing: 'continuous',
            oncePerTurn: true,
            damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
            actions: [],
          },
        ],
      });
      const life = createTestCard({ gameCardId: 'life-1' });
      const lifeTwo = createTestCard({ gameCardId: 'life-2' });
      const G = createTestGameState({
        playerField: createTestField({ deck: [createTestCard({ gameCardId: 'follow-up-draw' })] }),
        playerTwoField: createTestField({ frontLine: [provider], life: [life, lifeTwo] }),
      });
      const ability: CardAbility = {
        id: 'damage-then-draw',
        timing: 'onPlayed',
        actions: [
          { type: 'dealDamage', count: 2 },
          { type: 'draw', count: 1 },
        ],
      };

      expect(
        resolveEffect(
          G,
          ability,
          'source',
          '0',
          false,
          withContext ? { executeActions } : undefined,
        ),
      ).toBe(true);
      expect(G.pendingAbilities).toHaveLength(1);
      expect(G.activeResolution?.pendingDamagePacket).toBeDefined();
      const choice = G.activeResolution!.choices![0]!;
      expect(
        resolveDirectDamagePacketChoice(G, choice.id, G.activeResolution!.resolutionDecision),
      ).toEqual({
        initialCount: 0,
      });
      expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickAbilityTarget',
        playerId: '0',
      });
      const pending = G.pendingAbilities[0];
      expect(executeActionStep(G, pending)).toEqual({ status: 'INVALID' });
      G.activeResolution!.targets = ['life-2'];
      expect(executeActionStep(G, pending)).toMatchObject({ status: 'CONTINUE', initialCount: 1 });
      resolvePendingAbilityQueue(G, '0', 1);
      expect(G.playerTwoField.life).toHaveLength(1);
      expect(G.playerTwoField.life[0].gameCardId).toBe('life-1');
      expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['follow-up-draw']);
      expect(G.pendingAbilities).toEqual([]);
    },
  );
  it('queues a nested damage producer without reentering the active parent', () => {
    const parent: CardAbility = {
      id: 'parent',
      timing: 'onPlayed',
      actions: [{ type: 'draw', count: 1 }],
    };
    const child: CardAbility = {
      id: 'child',
      timing: 'onPlayed',
      actions: [{ type: 'dealDamage', count: 2 }],
    };
    const G = createTestGameState({
      pendingAbilities: [
        {
          ability: parent,
          sourceCardId: 'parent-source',
          playerId: '0',
          costPaid: true,
          preambleChecked: true,
        },
      ],
      activeResolution: {
        ability: parent,
        sourceCardId: 'parent-source',
        playerId: '0',
        phase: 'ITERATING_ACTIONS',
        actionIndex: 0,
      },
    });
    const active = G.activeResolution;
    const handBefore = [...G.playerField.hand];
    expect(resolveEffect(G, child, 'child-source', '0', true, { executeActions })).toBe(true);
    expect(G.activeResolution).toBe(active);
    expect(G.activeResolution?.actionIndex).toBe(0);
    expect(G.pendingAbilities.map((pending) => pending.ability.id)).toEqual(['parent', 'child']);
    expect(G.playerField.hand).toEqual(handBefore);
  });
});
