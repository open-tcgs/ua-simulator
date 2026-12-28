import { describe, it, expect } from 'vitest';
import { handleResolvingAttackWinTriggers } from './handleResolvingAttackWinTriggers';
import { handleImpactLifeTargeting } from './handleImpactLifeTargeting';
import {
  createTestCard,
  createTestCombatState,
  createTestGameState,
} from '../../../../test/factories';

describe('handleResolvingAttackWinTriggers', () => {
  it('queues both battle-win timings for an attacking character that won battle', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'attack-win',
          timing: 'onAttackWin',
          conditions: [{ type: 'battleResult', value: 'win' }],
          actions: [{ type: 'draw', count: 1 }],
        },
        {
          id: 'battle-win',
          timing: 'onBattleWin',
          conditions: [{ type: 'triggeringCardIsSource' }, { type: 'battleResult', value: 'win' }],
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
      battleResult: 'win',
      blockerCardId: 'blocker',
    });

    handleResolvingAttackWinTriggers(G, '0');

    expect(G.triggerBuffer.map(({ ability }) => ability.id)).toEqual(['attack-win', 'battle-win']);
    expect(G.triggerBuffer).toContainEqual(
      expect.objectContaining({
        ability: expect.objectContaining({ id: 'attack-win' }),
        context: expect.objectContaining({
          battleResult: 'win',
          attackerCardId: 'attacker',
          blockerCardId: 'blocker',
        }),
      }),
    );
    expect(G.combatState.phase).toBe('IMPACT_LIFE_TARGETING');
  });

  it.each([true, false])('queues a passive self grant only while it qualifies (%s)', (qualifies) => {
    const G = createTestGameState({ turnPlayerId: '0' });
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'passive-attack-win',
          timing: 'duringYourTurn',
          conditions: [{ type: 'zoneCheck', value: 'energyLine', targetField: 'self', count: 1 }],
          actions: [
            {
              type: 'gainAbility',
              target: 'self',
              grantedAbility: {
                id: 'ready-on-win',
                timing: 'onAttackWin',
                oncePerTurn: true,
                actions: [{ type: 'switchState', target: 'self', state: 'active' }],
              },
            },
          ],
        },
      ],
    });
    G.playerField.frontLine = [attacker, { ...attacker, gameCardId: 'other' }];
    if (qualifies) G.playerField.energyLine = [createTestCard({ gameCardId: 'energy' })];
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      targetedPlayer: '1',
      battleResult: 'win',
    });

    handleResolvingAttackWinTriggers(G, '0');

    expect(G.triggerBuffer.map(({ sourceCardId, ability }) => [sourceCardId, ability.id])).toEqual(
      qualifies ? [['attacker', 'ready-on-win-self-attack-win-attacker']] : [],
    );
  });

  it('publishes Impact and same-source battle-win effects for turn-player ordering', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'battle-win',
          timing: 'onBattleWin',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.life = [createTestCard({ gameCardId: 'life' })];
    G.combatState = createTestCombatState({
      attackerId: '0',
      attackerIndex: 0,
      targetedPlayer: '1',
      battleResult: 'win',
      impactAtBattleWin: 1,
    });

    expect(handleResolvingAttackWinTriggers(G, '1')).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'orderTriggers',
      playerId: '0',
    });
    expect(G.triggerBuffer.map(({ ability }) => ability.id)).toEqual([
      'battle-win',
      'combat-impact-order-entry',
    ]);
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.playerTwoField.life).toHaveLength(1);
  });

  it('does not queue onAttackWin when the attacker lost', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      abilities: [
        {
          id: 'attack-win',
          timing: 'onAttackWin',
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
      battleResult: 'loss',
    });

    handleResolvingAttackWinTriggers(G, '0');

    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.combatState.phase).toBe('IMPACT_LIFE_TARGETING');
  });
  it('preserves selected non-top Impact life targets when no replacement applies', () => {
    const attacker = createTestCard({
      gameCardId: 'impact-attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.playerTwoField.life = ['top', 'selected', 'last'].map((gameCardId) =>
      createTestCard({ gameCardId }),
    );
    G.combatState = createTestCombatState({
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: 0,
      targetedPlayer: '1',
      battleResult: 'win',
      targetedLife: [1],
    });
    handleResolvingAttackWinTriggers(G, '0');
    expect(G.combatState.targetedLife).toEqual([1]);
    expect(handleImpactLifeTargeting(G, '0')).toBeUndefined();
    expect(G.playerTwoField.life.map((card) => card.gameCardId)).toEqual(['top', 'last']);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toEqual(['selected']);
  });
});
