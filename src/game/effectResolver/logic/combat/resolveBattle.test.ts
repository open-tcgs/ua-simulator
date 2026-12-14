import { describe, it, expect, vi } from 'vitest';
import { resolveBattle } from './resolveBattle';
import { createTestCard, createTestGameState } from '../../../test/factories';
import * as combatResultModule from './resolveCombatResult';
import { CombatResolutionResult } from '../../types';

describe('resolveBattle', () => {
  it('should resolve battle between attacker and blocker', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', power: 3000, restForDuration: 0 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 2000, restForDuration: 0 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveBattle(G, 0, '0', ['0', '1']);

    if (result.combatEnded) throw new Error('Combat should not have ended');
    expect(result.status).toBe('COMPLETE');
    expect(blocker.restForDuration).toBe(1);
    expect(G.turnHistory.blockCount['blocker']).toBe(1);
    expect(G.playerTwoField.sidelined).toContain(blocker);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'battleResolved',
        result: 'win',
      }),
    );
  });

  it('should stash blockerCardId on combatState', () => {
    const attacker = createTestCard({ gameCardId: 'attacker', power: 3000, restForDuration: 0 });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 2000, restForDuration: 0 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    resolveBattle(G, 0, '0', ['0', '1']);

    expect(G.combatState.blockerCardId).toBe('blocker');
  });

  it('should handle invalid state', () => {
    const G = createTestGameState();
    const result = resolveBattle(G, 0, '0', ['0', '1']);
    expect(result.invalid).toBe(true);
  });

  it('should handle missing attacker', () => {
    const blocker = createTestCard({ gameCardId: 'blocker' });
    const G = createTestGameState();
    G.playerTwoField.frontLine = [blocker];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveBattle(G, 0, '0', ['0', '1']);
    expect(result.combatEnded).toBe(true);
    expect(G.combatState?.attackerIndex).toBeNull();
  });

  it('defers Impact until the Impact life targeting phase', () => {
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker', power: 1000 });
    const G = createTestGameState();
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];
    const lifeCard = createTestCard({
      gameCardId: 'life1',
      abilities: [{ id: 'trigger', timing: 'onTrigger', actions: [] }],
    });
    G.playerTwoField.life = [lifeCard];
    G.combatState = {
      attackerIndex: 0,
      attackerId: '0',
      blockerIndex: null,
      targetedLife: [0],
      lifeToTarget: 1,
      targetedPlayer: '1',
      snipeTargetIndex: null,
      attackerZone: 'frontLine',
    };

    const result = resolveBattle(G, 0, '0', ['0', '1']);

    expect(result.impactDamageDealt).toBe(false);
    expect(result.abilitiesTriggered).toBe(false);
    expect(G.playerTwoField.life).toContain(lifeCard);
    expect(G.resolution).toEqual([]);
  });

  it.each([
    ['0', '1'],
    ['1', '0'],
  ])(
    'preserves WAITING_FOR_INPUT ownership when attacker is %s and resolver owner is %s',
    (attackerPlayer, resolverPlayer) => {
      const attacker = createTestCard({ gameCardId: 'attacker', power: 3000, restForDuration: 0 });
      const blocker = createTestCard({ gameCardId: 'blocker', power: 2000, restForDuration: 0 });
      const G = createTestGameState();
      const attackerField = attackerPlayer === '0' ? G.playerField : G.playerTwoField;
      const defenderField = attackerPlayer === '0' ? G.playerTwoField : G.playerField;
      attackerField.frontLine = [attacker];
      defenderField.frontLine = [blocker];
      G.combatState = {
        attackerIndex: 0,
        attackerId: attackerPlayer,
        blockerIndex: null,
        targetedLife: [],
        lifeToTarget: 1,
        targetedPlayer: attackerPlayer === '0' ? '1' : '0',
        snipeTargetIndex: null,
        attackerZone: 'frontLine',
      };

      const spy = vi.spyOn(combatResultModule, 'resolveCombatResult').mockReturnValue({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickFieldReplacement',
        playerId: resolverPlayer,
        impactDamageDealt: false,
        battleResult: 'win',
      } as CombatResolutionResult & { impactDamageDealt: boolean; battleResult: 'win' });

      const result = resolveBattle(G, 0, attackerPlayer, ['0', '1']);

      expect(result.status).toBe('WAITING_FOR_INPUT');
      expect(result.playerId).toBe(resolverPlayer);
      expect(result.stage).toBe('pickFieldReplacement');
      spy.mockRestore();
    },
  );
});
