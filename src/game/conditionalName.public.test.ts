import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

function addConditionalBase(
  driver: GameTestDriver,
  owner: '0' | '1' = '0',
  suppressed = false,
  includeEnabler = true,
) {
  const enabler = includeEnabler
    ? driver.addCard(createTestCard({ name: 'KAMEN RIDER KNIGHT SURVIVE' }), {
        id: `name-enabler-${owner}`,
        zone: 'frontLine',
        player: owner,
      })
    : undefined;
  const base = driver.addCard(
    createTestCard({
      name: 'DARK WING',
      suppressedTimings: suppressed ? ['continuous'] : [],
      abilities: [
        {
          id: 'dark-wing-conditional-name',
          timing: 'continuous',
          conditions: [{ type: 'cardExists', targetCardName: 'KAMEN RIDER KNIGHT SURVIVE' }],
          nameReplacement: { name: 'DARKRAIDER' },
          actions: [],
        },
      ],
    }),
    { id: `name-base-${owner}`, zone: 'frontLine', player: owner },
  );
  return { enabler, base };
}

function addRaidCard(driver: GameTestDriver) {
  return driver.addCard(
    createTestCard({
      name: 'Dark Raider Top',
      apCost: 0,
      requiredEnergy: 0,
      raidTargets: ['DARKRAIDER'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id: 'conditional-name-raid', zone: 'hand', player: '0' },
  );
}

describe('conditional effective names through public moves', () => {
  it('admits a Raid against the live replacement name', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3).addEnergy('0', 2);
    const { base } = addConditionalBase(driver);
    const raid = addRaidCard(driver);

    expect((await driver.raidCard(raid, base, 'frontLine')).applied).toBe(true);
    expect(driver.isInZone(raid, 'frontLine', '0')).toBe(true);
  });

  it('rejects an opposing enabler and a suppressed replacement', async () => {
    const opposing = new GameTestDriver();
    opposing
      .setTurn('0')
      .setLife('0', 5)
      .setLife('1', 5)
      .updateAvailableAp('0', 3)
      .addEnergy('0', 2);
    const { base: opposingBase } = addConditionalBase(opposing, '0', false, false);
    opposing.addCard(createTestCard({ name: 'KAMEN RIDER KNIGHT SURVIVE' }), {
      id: 'opposing-survive',
      zone: 'frontLine',
      player: '1',
    });
    const opposingRaid = addRaidCard(opposing);
    await expect(opposing.raidCard(opposingRaid, opposingBase, 'frontLine')).rejects.toThrow(
      /raidCard.*was illegal/,
    );
    expect(opposing.isInZone(opposingRaid, 'hand', '0')).toBe(true);
    expect(opposing.isInZone(opposingBase, 'frontLine', '0')).toBe(true);

    const suppressed = new GameTestDriver();
    suppressed
      .setTurn('0')
      .setLife('0', 5)
      .setLife('1', 5)
      .updateAvailableAp('0', 3)
      .addEnergy('0', 2);
    const { base: suppressedBase } = addConditionalBase(suppressed, '0', true);
    const suppressedRaid = addRaidCard(suppressed);
    await expect(suppressed.raidCard(suppressedRaid, suppressedBase, 'frontLine')).rejects.toThrow(
      /raidCard.*was illegal/,
    );
    expect(suppressed.isInZone(suppressedRaid, 'hand', '0')).toBe(true);
    expect(suppressed.isInZone(suppressedBase, 'frontLine', '0')).toBe(true);
  });

  it('captures printed and effective names at play-event time', async () => {
    const driver = new GameTestDriver();
    driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
    addConditionalBase(driver);
    const played = driver.addCard(
      createTestCard({
        name: 'DARK WING',
        apCost: 0,
        requiredEnergy: 0,
        abilities: [
          {
            id: 'snapshot-conditional-name',
            timing: 'continuous',
            conditions: [{ type: 'cardExists', targetCardName: 'KAMEN RIDER KNIGHT SURVIVE' }],
            nameReplacement: { name: 'DARKRAIDER' },
            actions: [],
          },
        ],
      }),
      { id: 'snapshot-name-card', zone: 'hand', player: '0' },
    );

    expect((await driver.playCard(played, 'frontLine')).applied).toBe(true);
    const event = driver.G.turnHistory.events.find(
      (candidate) => candidate.type === 'playedCard' && candidate.cardId === played,
    );
    expect(event?.type === 'playedCard' ? event.cardSnapshot : undefined).toMatchObject({
      name: 'DARK WING',
      effectiveName: 'DARKRAIDER',
    });
  });
});
