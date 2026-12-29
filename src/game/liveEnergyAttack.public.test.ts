import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, createTestGameState } from './test';
import { createIntegrationMatch } from './test/driver/integrationMatch';
import { hasAttackFromEnergyLine } from './effectResolver/queries/cardKeywords';

function setup({
  withAlly = true,
  withBlocker = true,
  stage = 'combat',
}: {
  withAlly?: boolean;
  withBlocker?: boolean;
  stage?: 'combat' | 'main';
} = {}) {
  const attacker = createTestCard({
    gameCardId: 'attacker',
    restForDuration: 0,
    power: 5000,
    keywords: {
      snipe: { name: 'snipe', value: 1 },
      mustAttackIfAble: { name: 'mustAttackIfAble', value: 1 },
    },
    abilities: [
      {
        id: 'conditional-energy-line-permission',
        timing: 'continuous',
        conditions: [
          { type: 'cardExists', targetField: 'self', restrictions: { name: 'Required Ally' } },
        ],
        actions: [{ type: 'gainKeyword', target: 'self', keyword: 'attackFromEnergyLine' }],
      },
    ],
  });
  const ally = createTestCard({ name: 'Required Ally', restForDuration: 1 });
  const blocker = createTestCard({ gameCardId: 'blocker', restForDuration: 0, power: 3000 });
  return createIntegrationMatch(
    createTestGameState({
      setupComplete: true,
      stage,
      playerField: createTestField({
        energyLine: withAlly ? [attacker, ally] : [attacker],
        life: [createTestCard(), createTestCard()],
      }),
      playerTwoField: createTestField({
        frontLine: withBlocker ? [blocker] : [],
        life: [createTestCard(), createTestCard()],
      }),
    }),
  );
}

describe('live Energy Line attack permission', () => {
  it('allows a normal attack from Main and lets the opponent block it', async () => {
    const match = await setup({ stage: 'main' });
    const state = match.getState('0');
    const attacker = state.playerField.energyLine[0];
    expect(hasAttackFromEnergyLine(attacker, state, '0')).toBe(true);

    expect((await match.attack(0, '0', 'energyLine')).applied).toBe(true);
    expect((await match.targetLife(0)).applied).toBe(true);
    expect((await match.declareBlock(0, '1')).applied).toBe(true);
    expect(match.getState('0').playerTwoField.life).toHaveLength(2);
    expect(match.isInZone('1', 'blocker', 'sidelined')).toBe(true);
  });

  it('allows Snipe and commits just one declaration from combat', async () => {
    const match = await setup();
    expect((await match.snipeAttack(0, '0', 'energyLine')).applied).toBe(true);
    expect((await match.selectSnipeTarget(0)).applied).toBe(true);
    expect(match.isInZone('1', 'blocker', 'sidelined')).toBe(true);
    expect(match.getState('0').playerTwoField.life).toHaveLength(2);
    expect(match.getState('0').turnHistory.attackCount.attacker).toBe(1);
  });

  it('rejects both attacks and allows ending combat when the live gate fails', async () => {
    const match = await setup({ withAlly: false });
    expect((await match.attack(0, '0', 'energyLine')).applied).toBe(false);
    expect((await match.snipeAttack(0, '0', 'energyLine')).applied).toBe(false);
    expect(match.getState('0').turnHistory.attackCount.attacker).toBeUndefined();
    expect((await match.endCombat()).applied).toBe(true);
  });

  it('counts the legal Energy Line attacker toward the mandatory attack from combat', async () => {
    const match = await setup({ withBlocker: false });
    expect((await match.endCombat()).applied).toBe(false);
    expect((await match.attack(0, '0', 'energyLine')).applied).toBe(true);
    expect((await match.targetLife(0)).applied).toBe(true);
    expect(match.getState('0').playerTwoField.life).toHaveLength(1);
    expect((await match.endCombat()).applied).toBe(true);
  });
});
