import { describe, expect, it } from 'vitest';
import type { CardAbility } from '@core-types';
import { createTestCard, GameTestDriver } from './test';

const observerAbility: CardAbility = {
  id: 'covered-observer-draw',
  timing: 'onPlayed',
  oncePerTurn: true,
  conditions: [{ type: 'isNotSource' }, { type: 'zoneCheck', value: 'frontLine' }],
  actions: [{ type: 'draw', count: 1 }],
};

function setup() {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.field('0').hand = [];
  driver.field('0').deck = [];
  const observer = driver.addCard(
    createTestCard({ name: 'Observer', abilities: [structuredClone(observerAbility)] }),
    { zone: 'frontLine', id: 'observer' },
  );
  const ordinary = driver.addCard(createTestCard(), { zone: 'hand', id: 'ordinary' });
  const raid = driver.addCard(
    createTestCard({ raidTargets: ['Observer'], keywords: { raid: { name: 'raid', value: 1 } } }),
    { zone: 'hand', id: 'raid' },
  );
  driver.addCard(createTestCard(), { zone: 'deck', id: 'first-draw' });
  driver.addCard(createTestCard(), { zone: 'deck', id: 'second-draw' });
  return { driver, observer, ordinary, raid };
}

describe('eligibility of a Raid observer covered by placement', () => {
  it('keeps a field-line-suppressed observer out of the Raid trigger group', async () => {
    const { driver, observer, raid } = setup();
    const suppressor = driver.addCard(createTestCard(), { zone: 'frontLine', player: '1' });
    driver.G.fieldEffects.push({
      type: 'abilitySuppression',
      targetMode: 'restriction',
      targetRestrictions: { targetField: 'opponent', zones: ['frontLine'], name: 'Observer' },
      suppressedTimings: ['onPlayed'],
      sourceCardId: suppressor,
      playerId: '1',
      duration: 'turn',
    });

    await driver.raidCard(raid, observer, 'frontLine');

    expect(driver.findCard(raid)?.raidedCard).toBe(observer);
    expect(driver.field('0').deck).toHaveLength(2);
  });

  it('does not activate an observer that spent its per-card use before Raid clears it', async () => {
    const { driver, observer, ordinary, raid } = setup();
    await driver.playCard(ordinary, 'frontLine');
    expect(driver.G.turnHistory.usedAbilities).toContain(observerAbility.id);
    expect(driver.field('0').deck).toHaveLength(1);

    await driver.raidCard(raid, observer, 'frontLine');

    expect(driver.findCard(raid)?.raidedCard).toBe(observer);
    expect(driver.field('0').deck).toHaveLength(1);
    expect(driver.G.turnHistory.usedAbilities).not.toContain(observerAbility.id);
  });
});
