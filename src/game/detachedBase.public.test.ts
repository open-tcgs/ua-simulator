import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';

const ability = CardAbilitySchema.parse({
  id: 'raid-detach',
  timing: 'onPlayed',
  conditions: [{ type: 'isRaided' }],
  optional: true,
  cost: { placeFromHandToSideline: true },
  actions: [
    {
      type: 'moveToZone',
      target: 'choice',
      sourceZone: 'under',
      destinationZone: 'removal',
      detachBase: true,
      count: 1,
      saveResultAs: 'detached',
      parentRestrictions: {
        type: 'character',
        zones: ['frontLine', 'energyLine'],
        targetField: 'self',
        isRaided: true,
        excludeSource: true,
      },
      restrictions: { minSelection: 1, maxSelection: 1 },
    },
    {
      type: 'draw',
      dynamicCount: {
        source: 'savedResultPrintedStat',
        resultKey: 'detached',
        stat: 'energyGeneration',
        perCount: 1,
        baseValue: 1,
      },
      conditions: [{ type: 'savedResultCount', resultKey: 'detached', operator: '==', value: 1 }],
    },
  ],
});
async function setup(energyGeneration: number, host = true, pay = true) {
  const d = new GameTestDriver(undefined, { playerField: createTestField({ hand: [], deck: [] }) });
  d.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 2);
  d.addEnergy('0', 6, 'green');
  for (const [id, printed] of [
    ['host', energyGeneration],
    ['source', 4],
  ] as const) {
    d.addCard(
      createTestCard({
        name: id,
        color: 'green',
        energyGeneration: printed,
      }),
      { id: id + '-base', zone: 'frontLine' },
    );
    if (id === 'host' && !host) continue;
    d.addCard(
      createTestCard({
        name: id,
        color: 'green',
        energyGeneration: 3,
        raidTargets: [id],
        keywords: { raid: { name: 'raid', value: 1 } },
        abilities: id === 'source' ? [ability] : [],
      }),
      { id, zone: 'hand' },
    );
  }
  if (pay) d.addCard(createTestCard(), { id: 'pitch', zone: 'hand' });
  for (let i = 0; i < 6; i++) d.addCard(createTestCard(), { id: 'draw-' + i, zone: 'deck' });
  if (host) await d.raidCard('host', 'host-base', 'frontLine');
  await d.raidCard('source', 'source-base', 'frontLine');
  return d;
}

describe('detached base printed generation', () => {
  it.each([0, 1, 2])(
    'draws the selected base generation (%i) plus one after payment',
    async (printed) => {
      const d = await setup(printed);
      expect(d.resolution?.validTargets).toEqual(['pitch']);
      await d.pickTargets(['pitch']);
      expect(d.isInZone('pitch', 'sidelined', '0')).toBe(true);
      expect(d.resolution?.validTargets).toEqual(['host-base']);
      await expect(d.skipAbility()).rejects.toThrow();
      await expect(d.pickTargets(['source-base'])).rejects.toThrow();
      await d.pickTargets(['host-base']);
      expect(d.isInZone('host-base', 'removal', '0')).toBe(true);
      expect(d.findCard('host')?.isRaided).toBe(false);
      expect(d.findCard('source')?.raidedCard).toBe('source-base');
      expect(d.field('0').hand).toHaveLength(printed + 1);
      expect(d.resolution).toBeFalsy();
    },
  );
  it('declines both parts at the hand choice', async () => {
    const d = await setup(1);
    await d.skipAbility();
    expect(d.isInZone('pitch', 'hand', '0')).toBe(true);
    expect(d.findCard('host')?.isRaided).toBe(true);
    expect(d.field('0').deck).toHaveLength(6);
  });
  it.each([
    [true, false],
    [false, true],
  ])('skips the whole payment with host %s and pitch %s', async (host, pay) => {
    const d = await setup(1, host, pay);
    expect(d.resolution).toBeFalsy();
    expect(d.field('0').hand).toHaveLength(Number(pay));
    expect(d.field('0').deck).toHaveLength(6);
    expect(d.findCard('source')?.isRaided).toBe(true);
    if (host) expect(d.findCard('host')?.isRaided).toBe(true);
  });
});
