import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import type { ChooseTargetAction } from '../../types/actions/families';
import { historyCheckHandler } from './conditions/historyCheck';
import { resolveDynamicCount } from './queries/resolveDynamicCount';

it('counts a queued effect Raid as an Event when its source zone granted that type', async () => {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 2).setLife('1', 2);
  driver.addEnergy('0', 4).updateAvailableAp('0', 4);
  driver.addCard(
    createTestCard({
      abilities: [
        {
          id: 'sideline-event-types',
          timing: 'continuous',
          actions: [
            {
              type: 'addEffectiveType',
              effectiveType: 'event',
              restrictions: { type: 'character' },
              targetZones: ['sidelined'],
            },
          ],
        },
      ],
    }),
    { id: 'type-source', zone: 'energyLine' },
  );
  driver.addCard(
    createTestCard({
      type: 'event',
      abilities: [
        {
          id: 'queue-effect-raid',
          timing: 'onPlayed',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              zones: ['sidelined'],
              entryMode: 'playOrRaid',
              restrictions: { type: 'character' },
              minSelection: 1,
              maxSelection: 1,
            },
          ],
        },
      ],
    }),
    { id: 'event', zone: 'hand' },
  );
  driver.addCard(createTestCard({ name: 'Raid Base' }), { id: 'base', zone: 'frontLine' });
  driver.addCard(
    createTestCard({
      name: 'Raid Character',
      raidTargets: ['Raid Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id: 'raid', zone: 'sidelined' },
  );

  const eventCountPayoff = () =>
    resolveDynamicCount(driver.G, '0', {
      source: 'playedCardHistory',
      cardType: 'event',
      baseValue: 0,
      perCount: 1000,
    });
  await driver.playCard('event', 'frontLine');
  await driver.selectAndPlayCard('raid', 'frontLine', 'raid');
  expect(eventCountPayoff()).toBe(1000);
  await driver.raidTarget('base');

  expect(driver.isInZone('raid', 'frontLine', '0')).toBe(true);
  expect(
    driver.G.turnHistory.events.filter(
      (event) => event.type === 'playedCard' && event.cardId === 'raid',
    ),
  ).toEqual([
    expect.objectContaining({
      cardType: 'character',
      playedAsTypes: ['event'],
      originalSourceZone: 'sidelined',
      isRaid: true,
    }),
  ]);
  expect(
    historyCheckHandler(
      driver.G,
      {
        type: 'historyCheck',
        value: 'playedThisTurn',
        restrictions: { name: 'Raid Character', type: 'event' },
      },
      'event',
      '0',
    ),
  ).toBe(true);
  expect(eventCountPayoff()).toBe(2000);
});

describe('Impact from a completed effect Raid', () => {
  it.each([
    ['removal', 'raid', false],
    ['sidelined', 'raid', false],
    ['removal', 'play', false],
    ['removal', 'play', true],
  ] as const)('plays from %s in %s mode (cancel placement: %s)', async (zone, mode, cancel) => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 2).setLife('1', 2);
    driver.addEnergy('0', 4).updateAvailableAp('0', 4);
    driver.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          {
            id: 'effect-play',
            timing: 'onPlayed',
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                zones: ['sidelined', 'removal'],
                entryMode: 'playOrRaid',
                saveResultAs: 'okabe-entry',
                playState: 'resting',
                minSelection: 1,
                maxSelection: 1,
                restrictions: { name: 'Okabe Rintaro', type: 'character' },
              },
              {
                type: 'gainKeyword',
                target: 'savedResult',
                resultKey: 'okabe-entry',
                keyword: 'impact',
                count: 1,
                duration: 'turn',
                playEvent: { fromZone: 'removal', raid: true },
              },
            ],
          },
        ],
      }),
      { id: 'event', zone: 'hand' },
    );
    driver.addCard(createTestCard({ name: 'Raid Base' }), { id: 'base', zone: 'frontLine' });
    driver.addCard(
      createTestCard({
        name: 'Okabe Rintaro',
        raidTargets: ['Raid Base'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id: 'okabe', zone },
    );

    if (cancel) {
      for (const index of [1, 2, 3]) {
        driver.addCard(createTestCard(), { id: `occupied-${index}`, zone: 'frontLine' });
      }
    }

    await driver.playCard('event', 'frontLine');
    const playedEvents = () =>
      driver.G.turnHistory.events.filter(
        (event) => event.type === 'playedCard' && event.cardId === 'okabe',
      );
    expect(playedEvents()).toEqual([]);
    await driver.selectAndPlayCard('okabe', 'frontLine', mode);
    if (cancel) {
      expect(driver.stage).toBe('pickFieldReplacement');
      await driver.cancelFieldReplacement();
      expect(playedEvents()).toEqual([]);
      expect(driver.isInZone('okabe', zone, '0')).toBe(true);
      expect(driver.getImpactValue('okabe')).toBe(0);
      return;
    }

    if (mode === 'raid') {
      expect(playedEvents()).toEqual([]);
      await driver.raidTarget('base');
    }

    expect(driver.isInZone('okabe', 'frontLine', '0')).toBe(true);
    expect(driver.getImpactValue('okabe')).toBe(zone === 'removal' && mode === 'raid' ? 1 : 0);
    expect(playedEvents()).toEqual([
      expect.objectContaining({
        originalSourceZone: zone,
        isRaid: mode === 'raid',
        provenance: expect.objectContaining({
          category: 'ability',
          sourceCardId: 'event',
          sourceAbilityId: 'effect-play',
        }),
      }),
    ]);
  });
});

async function resolveLookedEntry(driver: GameTestDriver, play: 'play' | 'raid' | null) {
  if (!play) {
    await driver.orderDeck();
    await driver.orderDeck(['remaining', 'played']);
    expect(driver.isInZone('played', 'deck', '0')).toBe(true);
    return;
  }

  await driver.resolveLookedCardPlay(
    'window',
    'played',
    play === 'raid' ? undefined : 'frontLine',
    {
      remainderOrder: ['remaining'],
      playMode: play,
    },
  );
  if (play === 'raid') {
    expect(driver.stage).toBe('pickRaidTarget');
    expect(driver.G.activeResolution?.completedActionResults?.['looked-entry']?.entries).toEqual(
      [],
    );
    await driver.raidTarget('look-base');
  }
  expect(driver.isInZone('played', 'frontLine', '0')).toBe(true);
  expect(driver.findCard('played')?.restForDuration).toBe(1);
}

describe('looked-card play with a later hand pitch', () => {
  it.each([
    ['accept', 'play', 0],
    ['decline', 'play', 1],
    ['accept', 'raid', 0],
    ['decline', 'raid', 1],
    ['accept', null, null],
  ] as const)('resolves pitch %s after choosing a play (%s)', async (pitch, play, rest) => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 2).setLife('1', 2);
    driver.updateAvailableAp('0', 4);
    driver.field('0').deck = [];
    driver.addCard(
      createTestCard({
        type: 'event',
        abilities: [
          {
            id: 'look-and-pitch',
            timing: 'onPlayed',
            actions: [
              { type: 'lookAtTopDeck', lookId: 'window', visibility: 'look', count: 2 },
              {
                type: 'playLookedCards',
                lookId: 'window',
                saveResultAs: 'looked-entry',
                raid: true,
                selectionMin: 0,
                selectionMax: 1,
                playState: 'resting',
              },
              {
                type: 'placeRemainingLookedCards',
                lookId: 'window',
                destination: 'bottom',
                orderMode: 'chooseOrder',
              },
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'sidelined',
                restrictions: {
                  targetField: 'self',
                  zones: ['hand'],
                  minSelection: 0,
                  maxSelection: 1,
                },
                saveResultAs: 'pitch',
              },
              {
                type: 'switchState',
                state: 'active',
                target: 'savedResult',
                resultKey: 'looked-entry',
                restrictions: { targetField: 'self', zones: ['frontLine', 'energyLine'] },
                conditions: [{ type: 'savedResultCardMatch', resultKey: 'pitch' }],
              },
            ],
          },
        ],
      }),
      { id: 'event', zone: 'hand' },
    );
    driver.addCard(createTestCard(), { id: 'pitch', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'remaining', zone: 'deck' });
    driver.addCard(createTestCard({ name: 'Look Base' }), { id: 'look-base', zone: 'frontLine' });
    driver.addCard(
      createTestCard({
        raidTargets: ['Look Base'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id: 'played', zone: 'deck' },
    );

    await driver.playCard('event', 'frontLine');
    await resolveLookedEntry(driver, play);
    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.G.activeResolution?.completedActionResults?.['looked-entry']?.entries).toEqual(
      play ? [{ cardId: 'played', fromZone: 'deck', raid: play === 'raid' }] : [],
    );
    if (pitch === 'accept') {
      await driver.pickTarget('pitch');
    }
    await driver.confirmAbilityTargets();
    expect(driver.isInZone('pitch', pitch === 'accept' ? 'sidelined' : 'hand', '0')).toBe(true);
    if (play) expect(driver.findCard('played')?.restForDuration).toBe(rest);
    else expect(driver.isInZone('played', 'deck', '0')).toBe(true);
  });
});

it('filters each mixed play result before awarding Impact', async () => {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 2).setLife('1', 2);
  driver.addEnergy('0', 4).updateAvailableAp('0', 4);
  driver.addCard(
    createTestCard({
      type: 'event',
      abilities: [
        {
          id: 'mixed-effect-play',
          timing: 'onPlayed',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              entryMode: 'playOrRaid',
              minSelection: 3,
              maxSelection: 3,
              saveResultAs: 'mixed',
              zones: ['sidelined', 'removal'],
              restrictions: { name: 'Okabe Rintaro', type: 'character' },
            },
            {
              type: 'gainKeyword',
              target: 'savedResult',
              resultKey: 'mixed',
              playEvent: { fromZone: 'removal', raid: true },
              conditions: [
                {
                  type: 'savedResultCount',
                  resultKey: 'mixed',
                  playEvent: { fromZone: 'removal', raid: true },
                  operator: '==',
                  value: 1,
                },
              ],
              keyword: 'impact',
              count: 1,
              duration: 'turn',
            },
          ],
        },
      ],
    }),
    { id: 'mixed-event', zone: 'hand' },
  );

  for (const id of ['removal-base', 'sideline-base']) {
    driver.addCard(createTestCard({ name: 'Raid Base' }), { id, zone: 'frontLine' });
  }

  const entries = [
    ['ordinary', 'removal', 'play'],
    ['sideline-raid', 'sidelined', 'raid'],
    ['removal-raid', 'removal', 'raid'],
  ] as const;
  for (const [id, zone] of entries) {
    driver.addCard(
      createTestCard({
        name: 'Okabe Rintaro',
        raidTargets: ['Raid Base'],
        keywords: { raid: { name: 'raid', value: 1 } },
      }),
      { id, zone },
    );
  }

  await driver.playCard('mixed-event', 'frontLine');
  const staleDecision = driver.G.activeResolution?.resolutionDecision;
  expect(staleDecision).toBeDefined();
  for (const [id] of entries) await driver.pickTarget(id);
  await driver.confirmAbilityTargets();
  await expect(
    driver.selectAndPlayCard('ordinary', 'frontLine', 'play', '0', staleDecision),
  ).rejects.toThrow();
  for (const [id, zone, mode] of entries) {
    await driver.selectAndPlayCard(id, 'frontLine', mode);
    if (mode === 'raid')
      await driver.raidTarget(zone === 'removal' ? 'removal-base' : 'sideline-base');
  }

  for (const [id] of entries) expect(driver.isInZone(id, 'frontLine', '0')).toBe(true);
  expect(driver.getImpactValue('ordinary')).toBe(0);
  expect(driver.getImpactValue('sideline-raid')).toBe(0);
  expect(driver.getImpactValue('removal-raid')).toBe(1);
  await driver.selectAndPlayCard('removal-raid', 'frontLine', 'raid');
  expect(
    driver.G.turnHistory.events.filter(
      (event) => event.type === 'playedCard' && event.cardId === 'removal-raid',
    ),
  ).toHaveLength(1);
});

it('isolates the same result name across two queued on-play abilities', async () => {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 2).setLife('1', 2).updateAvailableAp('0', 4);
  const chooseHandCard: ChooseTargetAction = {
    type: 'chooseTarget',
    target: 'choice',
    restrictions: { targetField: 'self', zones: ['hand'], minSelection: 1, maxSelection: 1 },
  };
  driver.addCard(
    createTestCard({
      type: 'event',
      abilities: [
        {
          id: 'first',
          timing: 'onPlayed',
          actions: [
            {
              type: 'sideline',
              target: 'choice',
              restrictions: chooseHandCard.restrictions,
              saveResultAs: 'shared',
            },
            chooseHandCard,
          ],
        },
        {
          id: 'second',
          timing: 'onPlayed',
          actions: [
            chooseHandCard,
            { type: 'sideline', target: 'lastChosen', saveResultAs: 'shared' },
          ],
        },
      ],
    }),
    { id: 'queue-event', zone: 'hand' },
  );
  driver.addCard(createTestCard(), { id: 'first-card', zone: 'hand' });
  driver.addCard(createTestCard(), { id: 'second-card', zone: 'hand' });

  await driver.playCard('queue-event', 'frontLine');
  if (driver.stage === 'orderTriggers') await driver.chooseTriggerOrder([0, 1]);
  await driver.pickTarget('first-card');
  await driver.confirmAbilityTargets();
  expect(driver.stage).toBe('pickAbilityTarget');
  expect(driver.G.activeResolution?.completedActionResults?.shared).toEqual({
    kind: 'sideline',
    entries: [{ cardId: 'first-card' }],
  });

  await driver.pickTarget('second-card');
  await driver.confirmAbilityTargets();
  expect(driver.G.activeResolution?.ability?.id).toBe('second');
  expect(driver.G.activeResolution?.completedActionResults?.shared).toBeUndefined();

  await driver.pickTarget('second-card');
  await driver.confirmAbilityTargets();
  expect(driver.isInZone('second-card', 'sidelined', '0')).toBe(true);
  expect(driver.G.activeResolution?.completedActionResults).toBeUndefined();
});
