import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import { orchestration } from '../../../../moves/ability';
import { handleUnblockedLifeTargeting } from './handleUnblockedLifeTargeting';

describe('handleUnblockedLifeTargeting', () => {
  it('drops excess provisional life targets when unblocked triggers reduce damage', () => {
    const G = createTestGameState();
    const attacker = createTestCard({ gameCardId: 'attacker', damage: 2 });
    G.playerField.frontLine = [attacker];
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.targetedPlayer = '1';
    G.combatState.targetedLife = [1, 0];
    G.fieldEffects.push({
      type: 'keywordRemoval',
      keyword: 'damageX',
      targetMode: 'snapshot',
      targetCardIds: [attacker.gameCardId],
      sourceCardId: 'source',
      playerId: '1',
      duration: 'turn',
    });

    handleUnblockedLifeTargeting(G, '0');

    expect(G.combatState.lifeToTarget).toBe(1);
    expect(G.combatState.targetedLife).toEqual([1]);
  });

  it('offers replacement before life targeting and freezes an accepted reduced count', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: 'attacker', damage: 2 })];
    G.playerTwoField.frontLine = [
      createTestCard({
        gameCardId: 'replacement',
        abilities: [
          {
            id: 'replace-unblocked',
            timing: 'continuous',
            oncePerTurn: true,
            damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
            actions: [],
          },
        ],
      }),
    ];
    G.playerTwoField.life = [createTestCard(), createTestCard()];
    G.combatState.targetedPlayer = '1';
    G.combatState.attackerId = '0';
    G.combatState.attackerIndex = 0;
    G.combatState.attackerCardId = 'attacker';
    G.combatState.battleResult = 'notBlocked';
    G.combatState.phase = 'UNBLOCKED_LIFE_TARGETING';
    G.combatState.lifeToTarget = 2;

    const offered = handleUnblockedLifeTargeting(G, '0');
    expect(offered).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    const choice = G.activeResolution!.choices![0];
    const publicResult = orchestration.pickChoice(
      G,
      '1',
      choice.id,
      G.activeResolution!.resolutionDecision,
    );
    expect(publicResult).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'combat' });
    expect(G.combatState.phase).toBe('LIFE_TARGETING');
    expect(G.combatState.lifeDamagePacketCount).toBe(1);
    expect(G.playerTwoField.life).toHaveLength(2);
  });
});
