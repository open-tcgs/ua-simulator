import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../../test';
import type { ReduceRequiredEnergyAction } from '../../../types/actions/reduceRequiredEnergy';
import { canPlayCard } from './canPlayCard';

const hiddenUnderCard = { operator: '>=', value: 1, visibility: 'hidden' } as const;
const cases = [
  { label: 'Land Gamera', name: 'Gamera', color: 'green', cost: 10, affinity: 'Land' },
  { label: 'face-down Rin', name: 'Itoshi Rin', color: 'red', cost: 8 },
  { label: 'face-down Bachira', name: 'Bachira Meguru', color: 'red', cost: 7 },
] as const;

function setup(row: (typeof cases)[number], energy: number) {
  const driver = new GameTestDriver();
  const { name, color, cost } = row;
  const hasAffinity = 'affinity' in row;
  const good = driver.addCard(
    createTestCard({
      name,
      color,
      ...(hasAffinity
        ? { affinities: row.affinity }
        : {
            cardsUnder: [createTestCard({ gameCardId: 'private-under', visibility: 'private' })],
          }),
    }),
    { id: 'eligible-base', zone: 'frontLine', player: '0' },
  );
  const bad = driver.addCard(
    createTestCard({
      name,
      color,
      ...(hasAffinity
        ? { affinities: 'Sea' }
        : {
            cardsUnder: [createTestCard({ gameCardId: 'public-under', visibility: 'public' })],
          }),
    }),
    { id: 'other-base', zone: 'frontLine', player: '0' },
  );
  const reduction: ReduceRequiredEnergyAction = {
    type: 'reduceRequiredEnergy',
    target: 'self',
    appliesTo: ['raid'],
    amount: 2,
    raidBaseRestrictions: hasAffinity
      ? { affinity: row.affinity }
      : { cardsUnderCount: hiddenUnderCard },
  };
  const raid = driver.addCard(
    createTestCard({
      name,
      color,
      requiredEnergy: cost,
      raidTargets: [name],
      keywords: { raid: { name: 'raid', value: 1 } },
      abilities: [{ id: 'self-raid-discount', timing: 'continuous', actions: [reduction] }],
    }),
    { id: 'raid', zone: 'hand', player: '0' },
  );
  driver.addCard(createTestCard({ color, energyGeneration: energy }), {
    id: 'energy',
    zone: 'energyLine',
    player: '0',
  });
  driver.setLife('0', 3);
  driver.setLife('1', 3);
  driver.updateResources('0');
  driver.updateAvailableAp('0', 1);
  return { driver, raid, good, bad };
}

describe('chosen-base self Raid discount', () => {
  it.each(cases)('browses and commits the exact qualifying base for $label', async (row) => {
    const { driver, raid, good, bad } = setup(row, row.cost - 2);
    const card = driver.findCard(raid)!;
    expect(canPlayCard(driver.G, driver.field('0'), card, '0', { playAsRaid: true })).toBe(true);
    await expect(driver.playCard(raid, 'frontLine')).rejects.toThrow(/illegal/);
    await expect(driver.raidCard(raid, bad, 'frontLine')).rejects.toThrow(/illegal/);
    expect(driver.isInZone(raid, 'hand', '0')).toBe(true);
    expect(driver.isInZone(good, 'frontLine', '0')).toBe(true);
    expect(driver.isInZone(bad, 'frontLine', '0')).toBe(true);
    expect(driver.field('0').apAvailable).toBe(1);

    await driver.raidCard(raid, good, 'frontLine');
    expect(driver.findCard(raid)?.raidedCard).toBe(good);
    expect(driver.isInZone(bad, 'frontLine', '0')).toBe(true);
    expect(driver.field('0').apAvailable).toBe(0);
  });

  it.each(cases)('leaves a different base legal at full cost for $label', async (row) => {
    const { driver, raid, bad } = setup(row, row.cost);
    await driver.raidCard(raid, bad, 'frontLine');
    expect(driver.findCard(raid)?.raidedCard).toBe(bad);
  });
});
