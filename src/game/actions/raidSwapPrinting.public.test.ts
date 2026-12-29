import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';

const name = 'Sheryl Nome';
const print = {
  base: 'UA36BT/MCR-1-007',
  first: 'UA36BT/MCR-1-011',
  second: 'UA36BT/MCR-1-012',
};
const hasPromotedBase = {
  type: 'savedResultCount',
  resultKey: 'promoted-base',
  operator: '==',
  value: 1,
};

function makeAbility(excludePrinting: boolean) {
  return CardAbilitySchema.parse({
    id: 'exchange-sheryl-raid',
    timing: 'onPlayed',
    actions: [
      {
        type: 'deRaid',
        target: 'choice',
        destinationZone: 'sidelined',
        saveResultAs: 'promoted-base',
        restrictions: {
          targetField: 'self',
          zones: ['frontLine', 'energyLine'],
          name,
          isRaided: true,
          minSelection: 0,
          maxSelection: 1,
        },
      },
      { type: 'draw', count: 1, conditions: [hasPromotedBase] },
      {
        type: 'playCard',
        target: 'choice',
        zones: ['hand'],
        raid: true,
        raidOptions: { baseTarget: 'savedResult', baseResultKey: 'promoted-base' },
        paySelectedCardCost: true,
        minSelection: 0,
        maxSelection: 1,
        conditions: [hasPromotedBase],
        restrictions: {
          targetField: 'self',
          type: 'character',
          name,
          ignoreAp: true,
          ...(excludePrinting ? { excludesChosenCardProperties: ['cardNumber'] } : {}),
        },
      },
    ],
  });
}

type Outgoing = 'first' | 'second';

function addRaid(driver: GameTestDriver, id: string, cardNumber: string, requiredEnergy = 4) {
  return driver.addCard(
    createTestCard({
      name,
      cardNumber,
      requiredEnergy,
      raidTargets: [name],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id, zone: 'hand' },
  );
}

function setup(outgoing: Outgoing, excludePrinting = true) {
  const driver = new GameTestDriver();
  const ability = makeAbility(excludePrinting);
  driver.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.addCard(createTestCard({ energyGeneration: 5 }), { id: 'energy', zone: 'energyLine' });
  for (const id of ['first-base', 'second-base', 'unrelated-base']) {
    driver.addCard(createTestCard({ name, cardNumber: print.base }), { id, zone: 'frontLine' });
  }
  addRaid(driver, 'first-top', print.first);
  addRaid(driver, 'second-top', print.second);
  addRaid(driver, 'another-copy', print[outgoing]);
  addRaid(driver, 'alternate-art', print[outgoing] + '-ALT1');
  addRaid(driver, 'different-print', outgoing === 'first' ? print.second : print.first);
  addRaid(driver, 'cost-too-high', 'UA36BT/MCR-1-010', 20);
  driver.addCard(createTestCard({ name: 'Earlier Draw' }), { id: 'drawn', zone: 'deck' });
  driver.addCard(createTestCard({ name, cardNumber: 'UA36BT/MCR-1-008', abilities: [ability] }), {
    id: 'source',
    zone: 'hand',
  });
  return driver;
}

async function playExchangeSource(driver: GameTestDriver) {
  await driver.raidCard('first-top', 'first-base', 'frontLine');
  await driver.raidCard('second-top', 'second-base', 'frontLine');
  await driver.playCard('source', 'energyLine');
  expect(driver.stage).toBe('pickAbilityTarget');
  expect(driver.resolution?.validTargets).toEqual(
    expect.arrayContaining(['first-top', 'second-top']),
  );
  expect(driver.resolution?.validTargets).toHaveLength(2);
}

async function finishRaid(driver: GameTestDriver, cardId: string, outgoing: Outgoing) {
  const baseId = outgoing + '-base';
  await driver.pickTargets([cardId]);
  if (driver.G.pendingPlayCard) {
    if (driver.stage !== 'pickRaidTarget') await driver.pickPlacement('frontLine');
    await expect(driver.raidTarget('unrelated-base')).rejects.toThrow(/illegal/);
    await driver.raidTarget(baseId);
  }
  expect(driver.findCard(cardId)?.raidedCard).toBe(baseId);
  expect(driver.field('0').apAvailable).toBe(0);
  expect(driver.isInZone('unrelated-base', 'frontLine', '0')).toBe(true);
}

describe('re-Raid using a different printed card number', () => {
  it.each(['first', 'second'] as const)(
    'excludes copies of the selected %s Raid top',
    async (outgoing) => {
      const driver = setup(outgoing);
      await playExchangeSource(driver);
      await driver.pickTargets([outgoing + '-top']);

      expect(driver.isInZone(outgoing + '-top', 'sidelined', '0')).toBe(true);
      expect(driver.isInZone(outgoing + '-base', 'frontLine', '0')).toBe(true);
      expect(driver.isInZone('drawn', 'hand', '0')).toBe(true);
      expect(driver.resolution?.validTargets).toEqual(['different-print']);
      await expect(driver.pickTarget('another-copy')).rejects.toThrow(/illegal/);
      await expect(driver.pickTarget('alternate-art')).rejects.toThrow(/illegal/);
      await finishRaid(driver, 'different-print', outgoing);
      expect(driver.isInZone('another-copy', 'hand', '0')).toBe(true);
      expect(driver.isInZone('alternate-art', 'hand', '0')).toBe(true);
      const unaffected = outgoing === 'first' ? 'second' : 'first';
      expect(driver.findCard(unaffected + '-top')?.raidedCard).toBe(unaffected + '-base');
    },
  );

  it('leaves the stack and deck alone when no outgoing top is chosen', async () => {
    const driver = setup('first');
    await playExchangeSource(driver);
    await driver.pickTargets([]);
    expect(driver.findCard('first-top')?.raidedCard).toBe('first-base');
    expect(driver.findCard('second-top')?.raidedCard).toBe('second-base');
    expect(driver.isInZone('drawn', 'deck', '0')).toBe(true);
    expect(driver.stage).toBe('main');
  });

  it('keeps the old saved-base route available without any printing exclusion', async () => {
    const driver = setup('first', false);
    await playExchangeSource(driver);
    await driver.pickTargets(['first-top']);
    expect(driver.resolution?.validTargets).toEqual(
      expect.arrayContaining(['another-copy', 'alternate-art', 'different-print']),
    );
    await finishRaid(driver, 'another-copy', 'first');
  });
});
