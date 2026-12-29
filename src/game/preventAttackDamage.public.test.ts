import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { PreventAttackDamageActionSchema } from '../types/actions/preventAttackDamage';
import { preventAttackDamageHandler } from './actions/preventAttackDamage';

const prevent = { type: 'preventAttackDamage', target: 'self', duration: 'thisAttack' } as const;

function setup(life = 5, abilityDamage = false) {
  const d = new GameTestDriver();
  d.setTurn('0').setLife('0', 5).setLife('1', life);
  const attacker = d.addCard(
    createTestCard({
      gameCardId: 'attacker',
      power: 4000,
      restForDuration: 0,
      tempKeywords: {
        impact: { name: 'impact', value: 2 },
        doubleAttack: { name: 'doubleAttack', value: 1 },
        damageX: { name: 'damageX', value: 2 },
      },
      abilities: [
        {
          id: 'prevent',
          timing: 'onAttack',
          oncePerTurn: true,
          actions: abilityDamage ? [prevent, { type: 'dealDamage', count: 1 }] : [prevent],
        },
      ],
    }),
    { player: '0', zone: 'frontLine' },
  );
  return { d, attacker };
}

describe('attack damage prevention', () => {
  it('requires a self effect on the current attacker', () => {
    const { d, attacker } = setup();
    expect(PreventAttackDamageActionSchema.safeParse(prevent).success).toBe(true);
    for (const other of [{ target: 'choice' }, { duration: 'turn' }]) {
      expect(PreventAttackDamageActionSchema.safeParse({ ...prevent, ...other }).success).toBe(
        false,
      );
    }
    preventAttackDamageHandler(d.G, prevent, attacker, '0', 1);
    expect(d.G.combatState.attackDamagePrevented).toBeUndefined();
    Object.assign(d.G.combatState, { attackerCardId: attacker, attackerId: '0', lifeToTarget: 2 });
    preventAttackDamageHandler(d.G, prevent, 'another', '0', 1);
    preventAttackDamageHandler(d.G, prevent, attacker, '1', 1);
    expect(d.G.combatState.attackDamagePrevented).toBeUndefined();
    expect(d.G.combatState.lifeToTarget).toBe(2);
  });
  it('clears already targeted Life and expires before Double Attack', async () => {
    const { d, attacker } = setup(2);
    await d.attack(attacker);
    expect(d.field('1').life).toHaveLength(2);
    expect(d.findCard(attacker)?.restForDuration).toBe(0);
    await d.attack(attacker);
    expect(d.field('1').life).toHaveLength(0);
  });
  it('keeps battles intact but suppresses Impact damage', async () => {
    const { d, attacker } = setup();
    const blocker = d.addCard(
      createTestCard({ gameCardId: 'blocker', power: 1000, restForDuration: 0 }),
      { zone: 'frontLine', player: '1' },
    );
    await d.attack(attacker);
    await d.declareBlock(blocker, '1');
    expect(d.isInZone(blocker, 'sidelined', '1')).toBe(true);
    expect(d.field('1').life).toHaveLength(5);
    expect(d.G.combatState.attackerCardId).toBeUndefined();
  });
  it('still deals separate triggered ability damage', async () => {
    const { d, attacker } = setup(5, true);
    await d.attack(attacker);
    await d.pickTargets([d.field('1').life[1].gameCardId], '0');
    expect(d.field('1').life).toHaveLength(4);
    expect(d.G.combatState.attackerCardId).toBeUndefined();
  });
});
