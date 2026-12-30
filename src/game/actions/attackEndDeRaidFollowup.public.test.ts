import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';

const raidReady = CardAbilitySchema.parse({
  id: 'gamera-raid-activation',
  timing: 'onPlayed',
  conditions: [{ type: 'isRaided' }],
  actions: [{ type: 'switchState', target: 'self', state: 'active' }],
});

const attackEnd = CardAbilitySchema.parse({
  id: 'gamera-attack-end-bottom-and-play',
  timing: 'onAttackEnd',
  optional: true,
  confirmOptionalBeforeActions: true,
  namedOPT: 'Gamera attack-end bottom and play',
  conditions: [
    { type: 'isSource' },
    { type: 'isRaided' },
    {
      type: 'cardExists',
      restrictions: {
        targetField: 'self',
        zones: ['frontLine'],
        type: 'character',
        affinity: 'Child',
      },
    },
  ],
  actions: [
    {
      type: 'deRaid',
      target: 'self',
      destinationZone: 'deck',
      moveLocation: 'bottom',
      saveResultAs: 'promoted-base',
    },
    {
      type: 'playCard',
      target: 'choice',
      entryMode: 'playOrRaid',
      zones: ['hand'],
      playState: 'resting',
      minSelection: 0,
      maxSelection: 1,
      paySelectedCardCost: true,
      restrictions: { type: 'character', targetField: 'self', affinity: 'Sea', ignoreAp: true },
      conditions: [
        { type: 'savedResultCount', resultKey: 'promoted-base', operator: '==', value: 1 },
      ],
    },
  ],
});

type ChildLocation = 'frontLine' | 'energyLine' | 'opponentFrontLine';

function setup(childLocation: ChildLocation = 'frontLine', thirdCopy = false) {
  const driver = new GameTestDriver();
  const copies = thirdCopy ? ['first', 'second', 'third'] : ['first', 'second'];
  driver.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', copies.length);
  driver.addCard(createTestCard({ color: 'green', energyGeneration: 5 }), {
    id: 'energy',
    zone: 'energyLine',
  });
  driver.addCard(createTestCard({ affinities: 'Child', color: 'green' }), {
    id: 'child',
    player: childLocation === 'opponentFrontLine' ? '1' : '0',
    zone: childLocation === 'energyLine' ? 'energyLine' : 'frontLine',
  });
  for (const slot of copies) {
    driver.addCard(createTestCard({ name: 'Gamera', color: 'green', affinities: 'Sea' }), {
      id: slot + '-base',
      zone: 'frontLine',
    });
    driver.addCard(
      createTestCard({
        name: 'Gamera',
        color: 'green',
        requiredEnergy: 5,
        abilities: [raidReady, attackEnd],
        raidTargets: ['Gamera'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id: slot + '-top', zone: 'hand' },
    );
  }
  for (const id of ['old-bottom', 'old-top']) {
    driver.addCard(createTestCard({ visibility: 'hidden' }), { id, zone: 'deck' });
  }
  return driver;
}

function addFollowups(driver: GameTestDriver) {
  driver.addCard(createTestCard({ color: 'green', affinities: 'Sea', requiredEnergy: 5 }), {
    id: 'sea',
    zone: 'hand',
  });
  driver.addCard(
    createTestCard({
      name: 'Gamera',
      color: 'green',
      requiredEnergy: 5,
      affinities: '[Air], [Sea]',
      abilities: [raidReady],
      raidTargets: ['Gamera'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id: 'sea-raider', zone: 'hand' },
  );
  for (const [id, affinities, requiredEnergy, zone] of [
    ['wrong-trait', 'Land', 5, 'hand'],
    ['not-enough-energy', 'Sea', 6, 'hand'],
    ['wrong-zone', 'Sea', 5, 'sidelined'],
  ] as const) {
    driver.addCard(createTestCard({ color: 'green', affinities, requiredEnergy }), { id, zone });
  }
}

async function raidBoth(driver: GameTestDriver) {
  await driver.raidCard('first-top', 'first-base', 'frontLine');
  await driver.raidCard('second-top', 'second-base', 'frontLine');
  expect(driver.findCard('first-top')?.restForDuration).toBe(0);
  expect(driver.findCard('second-top')?.restForDuration).toBe(0);
}

async function acceptFirstAttack(driver: GameTestDriver) {
  const previousDeck = driver
    .field('0')
    .deck.map((card: { gameCardId: string }) => card.gameCardId);
  await driver.resolveDirectAttack('first-top', 0);
  expect(driver.isInZone('first-top', 'frontLine', '0')).toBe(true);
  expect(driver.field('1').life).toHaveLength(4);
  expect(driver.stage).toBe('resolveAbilities');
  expect(driver.resolution?.phase).toBe('AWAITING_OPTIONAL_CONFIRM');
  expect(driver.G.turnHistory.usedNamedAbilities).toEqual([]);
  await driver.confirmOptional(true);
  expect(driver.G.turnHistory.usedNamedAbilities).toEqual(['0:Gamera attack-end bottom and play']);
  expect(driver.field('0').deck.map((card: { gameCardId: string }) => card.gameCardId)).toEqual([
    'first-top',
    ...previousDeck,
  ]);
  expect(driver.isInZone('first-base', 'frontLine', '0')).toBe(true);
  expect(driver.findCard('first-base')?.restForDuration).toBeGreaterThan(0);
  expect(driver.findCard('second-top')?.raidedCard).toBe('second-base');
}

describe('attack-end de-Raid with optional hand play or Raid', () => {
  it.each(['play', 'raid'] as const)(
    'uses the post-promotion field to offer an eligible hand %s without AP',
    async (mode) => {
      const driver = setup();
      addFollowups(driver);
      await raidBoth(driver);
      expect(driver.field('0').apAvailable).toBe(0);

      await acceptFirstAttack(driver);
      expect(driver.resolution?.validTargets).toEqual(
        expect.arrayContaining(['sea', 'sea-raider']),
      );
      expect(driver.resolution?.validTargets).toHaveLength(2);
      const card = mode === 'play' ? 'sea' : 'sea-raider';
      await driver.pickTargets([card]);
      if (mode === 'play') {
        await driver.selectAndPlayCard(card, 'energyLine', 'play');
        expect(driver.isInZone(card, 'energyLine', '0')).toBe(true);
        expect(driver.findCard(card)?.restForDuration).toBeGreaterThan(0);
        expect(driver.isInZone('first-base', 'frontLine', '0')).toBe(true);
      } else {
        await driver.selectAndPlayCard(card, 'frontLine', 'raid');
        await driver.raidTarget('first-base');
        expect(driver.isInZone(card, 'frontLine', '0')).toBe(true);
        expect(driver.findCard(card)?.raidedCard).toBe('first-base');
        expect(driver.findCard(card)?.restForDuration).toBe(0);
      }
      expect(driver.field('0').apAvailable).toBe(0);
      expect(driver.findCard('second-top')?.raidedCard).toBe('second-base');
    },
  );

  it('permits zero follow-up cards and consumes the named use across both Gameras', async () => {
    const driver = setup();
    addFollowups(driver);
    await raidBoth(driver);
    await acceptFirstAttack(driver);
    await driver.pickTargets([]);
    expect(driver.isInZone('sea', 'hand', '0')).toBe(true);

    await driver.resolveDirectAttack('second-top', 0);
    expect(driver.stage).toBe('combat');
    expect(driver.findCard('second-top')?.raidedCard).toBe('second-base');
  });

  it('can decline the first Gamera, accept the second, and only use the ability once', async () => {
    const driver = setup('frontLine', true);
    addFollowups(driver);
    await raidBoth(driver);
    await driver.raidCard('third-top', 'third-base', 'frontLine');
    await driver.resolveDirectAttack('first-top', 0);
    await driver.confirmOptional(false);
    expect(driver.G.turnHistory.usedNamedAbilities).toEqual([]);
    expect(driver.findCard('first-top')?.raidedCard).toBe('first-base');
    expect(driver.isInZone('sea', 'hand', '0')).toBe(true);

    await driver.resolveDirectAttack('second-top', 0);
    expect(driver.field('1').life).toHaveLength(3);
    await driver.confirmOptional(true);
    expect(driver.isInZone('second-top', 'deck', '0')).toBe(true);
    expect(driver.resolution?.validTargets).toContain('sea');
    await driver.pickTargets([]);

    await driver.resolveDirectAttack('third-top', 0);
    expect(driver.field('1').life).toHaveLength(2);
    expect(driver.stage).toBe('combat');
    expect(driver.findCard('third-top')?.raidedCard).toBe('third-base');
    expect(driver.G.turnHistory.usedNamedAbilities).toEqual([
      '0:Gamera attack-end bottom and play',
    ]);
  });

  it.each(['energyLine', 'opponentFrontLine'] as const)(
    'does not trigger with a Child on the %s',
    async (childLocation) => {
      const driver = setup(childLocation);
      addFollowups(driver);
      await raidBoth(driver);
      await driver.resolveDirectAttack('first-top', 0);

      expect(driver.stage).toBe('combat');
      expect(driver.findCard('first-top')?.raidedCard).toBe('first-base');
      expect(driver.isInZone('sea', 'hand', '0')).toBe(true);
    },
  );

  it('can bottom the Raid top when there are no hand follow-up cards', async () => {
    const driver = setup();
    await raidBoth(driver);
    await acceptFirstAttack(driver);
    expect(driver.stage).toBe('combat');
  });
});
