import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../../test';
import type { CardCondition } from '../../../types/rules/conditions/schema';
import { CardConditionSchema } from '../../../types/rules/conditions/schema';

function setup() {
  const driver = new GameTestDriver();
  driver.setLife('0', 3);
  driver.setLife('1', 3);
  driver.updateAvailableAp('0', 2);
  driver.addCard(createTestCard(), { id: 'spare', zone: 'deck' });
  driver.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
  return driver;
}

function addRaid(
  driver: GameTestDriver,
  id: string,
  condition: CardCondition,
  targets: { raidTargets: string[] } | { steppedRaidTargets: string[] },
) {
  return driver.addCard(
    createTestCard({
      name: 'Gamera',
      ...targets,
      keywords: { raid: { name: 'raid', value: 1 } },
      abilities: [
        {
          id: 'draw-for-direct-raid-base',
          timing: 'onPlayed',
          conditions: [condition],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    }),
    { id, zone: 'hand' },
  );
}

describe('direct Raid base restrictions through Raid moves', () => {
  it.each([
    { affinity: 'Sea', base: '[Land], [Sea]', decoy: 'Air', draws: true },
    { affinity: 'Sea', base: 'Land', decoy: 'Sea', draws: false },
    { affinity: 'Air', base: 'Air', decoy: 'Sea', draws: true },
    { affinity: 'Air', base: 'Sea', decoy: 'Air', draws: false },
  ])('checks $affinity on the chosen $base base, with $decoy decoys', async (row) => {
    const driver = setup();
    const extra = createTestCard({
      gameCardId: 'extra',
      affinities: row.decoy,
      visibility: 'public',
    });
    const attachment = createTestCard({
      gameCardId: 'attachment',
      affinities: row.decoy,
      visibility: 'private',
    });
    const base = driver.addCard(
      createTestCard({ name: 'Gamera', affinities: row.base, cardsUnder: [extra, attachment] }),
      { id: 'base', zone: 'frontLine' },
    );
    const other = driver.addCard(createTestCard({ name: 'Gamera', affinities: row.decoy }), {
      id: 'other',
      zone: 'frontLine',
    });
    const condition = CardConditionSchema.parse({
      type: 'directRaidBaseRestriction',
      restrictions: { affinity: row.affinity },
    });
    const raid = addRaid(driver, 'raid', condition, { raidTargets: ['Gamera'] });

    await driver.raidCard(raid, base, 'frontLine');

    expect(driver.findCard(raid)?.raidedCard).toBe(base);
    expect(driver.findCard(raid)?.cardsUnder?.map(({ gameCardId }) => gameCardId)).toEqual([
      base,
      'extra',
      'attachment',
    ]);
    expect(driver.isInZone(other, 'frontLine', '0')).toBe(true);
    expect(driver.isInZone('draw', row.draws ? 'hand' : 'deck', '0')).toBe(true);
  });

  it('preserves the existing stepped Raid topology and linked-first-base requirement', async () => {
    const driver = setup();
    driver.addCard(createTestCard({ energyGeneration: 4 }), { id: 'energy', zone: 'energyLine' });
    const base = driver.addCard(
      createTestCard({ name: 'Gamera', affinities: 'Sea', requiredEnergy: 4 }),
      { id: 'base', zone: 'frontLine' },
    );
    const minimum: CardCondition = {
      type: 'directRaidBaseRestriction',
      restrictions: { energyMin: 4 },
    };
    const firstRaid = addRaid(driver, 'first', minimum, { raidTargets: ['Gamera'] });
    const steppedRaid = addRaid(driver, 'stepped', minimum, { steppedRaidTargets: ['Gamera'] });

    await driver.raidCard(firstRaid, base, 'frontLine');
    expect(driver.isInZone('draw', 'hand', '0')).toBe(true);

    await driver.raidCard(steppedRaid, firstRaid, 'frontLine');
    const top = driver.findCard(steppedRaid);
    expect(top?.raidedCard).toBe(base);
    expect(top?.cardsUnder?.map(({ gameCardId, visibility }) => [gameCardId, visibility])).toEqual([
      [firstRaid, 'private'],
      [base, 'public'],
    ]);
    expect(driver.isInZone('spare', 'deck', '0')).toBe(true);
  });
});
