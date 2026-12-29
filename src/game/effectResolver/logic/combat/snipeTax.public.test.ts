import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../../../test';
import { getLegalSnipeTargetIds } from '../../queries/snipeTargetRestrictions';
import { canConfirmAbilityTargets } from '../confirmAbilityTargets/confirmAbilityTargets';
import { moves } from '../../../moves/combat';

function setup(cards: number, count = 1, chooseOnly = false, free = true) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField(),
    playerTwoField: createTestField(),
  });
  d.setTurn('0').setLife('0', 5).setLife('1', 5);
  d.addCard(
    createTestCard({
      cardNumber: 'TEST-HUNTER',
      restForDuration: 0,
      power: 5000,
      keywords: { snipe: { name: 'snipe', value: 1 } },
    }),
    { id: 'hunter', player: '0', zone: 'frontLine' },
  );
  d.addCard(
    createTestCard({
      cardNumber: 'TEST-WARD',
      power: 2000,
      abilities: [
        {
          id: 'tax',
          timing: 'continuous',
          actions: [],
          protection: [
            {
              actions: chooseOnly ? ['choose'] : ['snipe'],
              sources: ['ability'],
              sourceOwner: 'opponent',
              enforcement: {
                mode: 'tax',
                cost: { placeFromHandToSideline: true, sidelineCount: count },
              },
            },
          ],
        },
      ],
    }),
    { id: 'ward', player: '1', zone: 'frontLine' },
  );
  if (free)
    d.addCard(createTestCard({ cardNumber: 'TEST-FREE', power: 2000 }), {
      id: 'free',
      player: '1',
      zone: 'frontLine',
    });
  for (let i = 0; i < cards; i++)
    d.addCard(createTestCard({ cardNumber: 'TEST-PAY-' + i }), {
      id: 'pay-' + i,
      player: '0',
      zone: 'hand',
    });
  return d;
}
describe('Snipe targeting taxes', () => {
  it('rejects a first Snipe from main with no affordable target', async () => {
    const d = setup(0, 1, false, false);
    await expect(d.snipeAttack('hunter')).rejects.toThrow();
    expect(d.G.combatState.attackerCardId).toBeUndefined();
  });
  it('excludes unaffordable targets at declaration and rejects forged selections without spending', async () => {
    const d = setup(1, 2);
    expect(
      getLegalSnipeTargetIds(d.G, d.field('0').frontLine[0]!, '0', d.field('1').frontLine),
    ).toEqual(['free']);
    await d.snipeAttack('hunter');
    expect(d.G.combatState.phase).toBe('SNIPE_TARGETING');
    expect(d.G.combatState.validTargetIds).toEqual(['free']);
    const before = structuredClone(d.G);
    expect(moves.selectSnipeTarget(d.G, 0, '0')).toEqual({ invalid: true });
    expect(d.G).toEqual(before);
    await d.selectSnipeTarget('free');
    expect(d.isInZone('free', 'sidelined', '1')).toBe(true);
    expect(d.field('0').hand).toHaveLength(1);
  });
  it('does not charge choose-only taxes for a Snipe', async () => {
    const d = setup(0, 1, true);
    await d.snipeAttack('hunter');
    expect(d.G.combatState.phase).toBe('SNIPE_TARGETING');
    await d.selectSnipeTarget('ward');
    expect(d.isInZone('ward', 'sidelined', '1')).toBe(true);
  });
  it.each([1, 2])(
    'commits a %i-card payment exactly once before starting battle',
    async (count) => {
      const d = setup(count + 1, count);
      await d.snipeAttack('hunter');
      expect(d.G.combatState.phase).toBe('SNIPE_TARGETING');
      await d.selectSnipeTarget('ward');
      expect(d.resolution?.unpaidTaxes).toHaveLength(1);
      expect(d.G.combatState.snipeTargetIndex).toBeNull();
      expect(moves.selectSnipeTarget(d.G, 1, '0')).toEqual({ invalid: true });
      await expect(d.pickTarget('free')).rejects.toThrow();
      expect(canConfirmAbilityTargets(d.G, '0')).toBe(false);
      await expect(d.confirmAbilityTargets()).rejects.toThrow();
      for (let i = 1; i <= count; i++) await d.pickTarget('pay-' + i);
      expect(d.field('0').hand).toHaveLength(count + 1);
      expect(canConfirmAbilityTargets(d.G, '0')).toBe(true);
      expect(canConfirmAbilityTargets(d.G, '1')).toBe(false);
      const stale = structuredClone(d.G);
      stale.playerTwoField.frontLine.shift();
      expect(canConfirmAbilityTargets(stale, '0')).toBe(false);
      await d.confirmAbilityTargets();
      expect(d.field('0').hand.map((c) => c.gameCardId)).toEqual(['pay-0']);
      expect(d.field('0').sidelined).toHaveLength(count);
      expect(d.isInZone('ward', 'sidelined', '1')).toBe(true);
      expect(d.resolution).toBeFalsy();
      expect(canConfirmAbilityTargets(d.G, '0')).toBe(false);
    },
  );
});
