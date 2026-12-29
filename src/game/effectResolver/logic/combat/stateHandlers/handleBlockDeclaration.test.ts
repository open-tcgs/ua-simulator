import { describe, it, expect } from 'vitest';
import { getBattleImpactValue } from './handleImpactLifeTargeting';
import { handleBlockDeclaration } from './handleBlockDeclaration';
import { GameTestDriver } from '../../../../test';
import { createTestGameState, createTestCard } from '../../../../test/factories';

describe('handleBlockDeclaration', () => {
  it('preserves a conditional ready through battle when the blocker falls behind', async () => {
    const d = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
    d.setTurn('0').setLife('0', 5).setLife('1', 5);
    const attacker = d.addCard(createTestCard({ power: 1000, restForDuration: 0 }), {
      zone: 'frontLine',
    });
    d.addCard(createTestCard({ restForDuration: 0 }), { zone: 'frontLine' });
    const blocker = d.addCard(
      createTestCard({
        power: 4000,
        restForDuration: 0,
        abilities: [
          {
            id: 'ready',
            timing: 'whenBlocking',
            conditions: [
              {
                type: 'fieldComparison',
                value: 'frontLine',
                operator: '<',
                restrictions: { type: 'character', isResting: false },
              },
            ],
            actions: [{ type: 'switchState', state: 'active', target: 'self' }],
          },
        ],
      }),
      { zone: 'frontLine', player: '1' },
    );
    await d.attack(attacker, '0');
    await d.targetLife(0, '1');
    expect((await d.declareBlock(blocker, '1')).applied).toBe(true);
    expect(d.findCard(blocker)?.restForDuration).toBe(0);
    expect(d.G.turnHistory.blockCount[blocker]).toBe(1);
  });

  it('returns WAITING_FOR_INPUT if blockerIndex is not set', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = null;
    G.combatState.targetedPlayer = '1';
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'blocker', restForDuration: 0 })];

    const result = handleBlockDeclaration(G, '1');

    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'block', playerId: '1' });
  });

  it('auto-advances to the unblocked trigger window if there are no legal blockers', () => {
    const G = createTestGameState();
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = null;
    G.combatState.targetedPlayer = '1';

    const result = handleBlockDeclaration(G, '1');

    expect(result).toBeUndefined();
    expect(G.combatState.phase).toBe('RESOLVING_ATTACK_UNBLOCKED_TRIGGERS');
  });

  it('advances to RESOLVING_BLOCK_TRIGGERS if blockerIndex is set and cards exist', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    const blocker = createTestCard({ gameCardId: 'blocker', restForDuration: 0 });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';

    const result = handleBlockDeclaration(G, '1');

    expect(blocker.restForDuration).toBe(1);
    expect(G.combatState.phase).toBe('RESOLVING_BLOCK_TRIGGERS');
    expect(result).toBeUndefined();
  });

  it('bails out if blockerIndex is set but blocker is missing', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker' });
    G.playerField.frontLine = [attacker];

    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.playerTwoField.frontLine = []; // Missing blocker

    const result = handleBlockDeclaration(G, '1');

    expect(G.combatState.phase).toBe('COMBAT_END');
    expect(G.combatState.error).toContain('Inconsistent state');
    expect(result).toEqual({ status: 'INVALID', playerId: '1' });
  });

  it('keeps preselected damage targets available for post-block Impact targeting', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blocker = createTestCard({ gameCardId: 'blocker' });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blocker];

    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';

    G.combatState.targetedLife = [0, 1];
    G.combatState.lifeToTarget = 2;

    handleBlockDeclaration(G, '0');

    expect(G.combatState.targetedLife).toEqual([0, 1]);
    expect(G.combatState.lifeToTarget).toBe(0);
    expect(G.combatState.phase).toBe('RESOLVING_BLOCK_TRIGGERS');
  });

  it('preserves chosen life at declaration and nullifies the attacker’s Impact at battle', () => {
    const G = createTestGameState();
    const attacker = createTestCard({
      gameCardId: 'attacker',
      keywords: { impact: { name: 'impact', value: 1 } },
    });
    const blockerWithNullify = createTestCard({
      gameCardId: 'blocker',
      keywords: { nullifyImpact: { name: 'nullifyImpact', value: 1 } },
    });
    G.playerField.frontLine = [attacker];
    G.playerTwoField.frontLine = [blockerWithNullify];

    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerZone = 'frontLine';
    G.combatState.blockerIndex = 0;
    G.combatState.targetedPlayer = '1';

    G.combatState.targetedLife = [0];
    G.combatState.lifeToTarget = 1;

    handleBlockDeclaration(G, '0');

    expect(G.combatState.targetedLife).toEqual([0]);
    expect(G.combatState.lifeToTarget).toBe(0);
    expect(getBattleImpactValue(G)).toBe(0);
    blockerWithNullify.keywords = {};
    expect(getBattleImpactValue(G)).toBe(1);
  });
});
