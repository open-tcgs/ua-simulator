import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';

async function stageEffectRaid(
  followUp: unknown,
  observerEnabled = false,
  baseZone: 'frontLine' | 'energyLine' = 'frontLine',
) {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 2).setLife('1', 2);
  driver.addEnergy('0', 4).updateAvailableAp('0', 3);
  const ability = CardAbilitySchema.parse({
    id: 'effect-raid-follow-up',
    timing: 'onPlayed',
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        zones: ['sidelined'],
        restrictions: { name: 'Raider' },
        minSelection: 0,
        maxSelection: 1,
        raid: true,
        raidOptions: { baseTarget: 'choice' },
        saveResultAs: 'raided',
      },
      {
        type: 'chooseTarget',
        target: 'choice',
        count: 1,
        restrictions: { zones: ['frontLine'], name: 'Decoy' },
      },
      followUp,
    ],
  });
  const event = driver.addCard(createTestCard({ type: 'event', abilities: [ability] }), {
    zone: 'hand',
  });
  const observer = CardAbilitySchema.parse({
    id: 'effect-raid-covered-observer',
    timing: 'onPlayed',
    triggerZones: ['frontLine'],
    conditions: [
      { type: 'isNotSource' },
      { type: 'zoneCheck', value: 'frontLine' },
      { type: 'triggeringCardMatch', restrictions: { name: 'Raider', isRaided: true } },
    ],
    actions: [{ type: 'draw', count: 1 }],
  });
  const base = driver.addCard(
    createTestCard({ name: 'Raid Base', abilities: observerEnabled ? [observer] : [] }),
    { zone: baseZone },
  );
  const decoy = driver.addCard(createTestCard({ name: 'Decoy' }), { zone: 'frontLine' });
  const raid = driver.addCard(
    createTestCard({
      name: 'Raider',
      raidTargets: ['Raid Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { zone: 'sidelined' },
  );
  if (observerEnabled) driver.addCard(createTestCard(), { zone: 'deck', id: 'observer-draw' });
  await driver.playCard(event, 'frontLine');
  return { driver, event, base, decoy, raid };
}

const grantImpact = {
  type: 'gainKeyword',
  target: 'savedResult',
  resultKey: 'raided',
  playEvent: { fromZone: 'sidelined', raid: true },
  keyword: 'impact',
  count: 1,
  duration: 'turn',
};

describe('direct effect Raid results', () => {
  it('resolves the covered observer after the effect that Raided onto it', async () => {
    const { driver, raid, base, decoy } = await stageEffectRaid(grantImpact, true);

    await driver.pickTargets([raid]);
    await driver.raidTarget(base);
    expect(driver.isInZone('observer-draw', 'deck', '0')).toBe(true);
    await driver.pickTargets([decoy]);
    expect(driver.isInZone('observer-draw', 'hand', '0')).toBe(true);
    expect(driver.findCard(raid)?.raidedCard).toBe(base);
  });

  it('records a queued Raid in its covered energy-line base zone', async () => {
    const { driver, raid, base, decoy } = await stageEffectRaid(grantImpact, true, 'energyLine');
    expect((await driver.selectAndPlayCard(raid, 'frontLine', 'raid')).applied).toBe(true);
    expect((await driver.raidTarget(base)).applied).toBe(true);
    await driver.pickTargets([decoy]);

    expect(driver.findCard(raid)?.raidedCard).toBe(base);
    expect(driver.isInZone(raid, 'energyLine', '0')).toBe(true);
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({ type: 'playedCard', cardId: raid, zone: 'energyLine', isRaid: true }),
    );
    expect(driver.isInZone('observer-draw', 'deck', '0')).toBe(true);
  });

  it.each(['confirm targets', 'inline placement'] as const)(
    'grants Impact to the committed Raid even after another choice (%s)',
    async (entry) => {
      const { driver, raid, base, decoy } = await stageEffectRaid(grantImpact);
      if (entry === 'inline placement') {
        await driver.selectAndPlayCard(raid, 'frontLine', 'raid');
      } else {
        await driver.pickTargets([raid]);
      }
      expect(driver.resolution?.completedActionResults?.raided?.entries).toEqual([]);
      expect(driver.getImpactValue(raid)).toBe(0);
      await driver.raidTarget(base);
      expect(driver.resolution?.completedActionResults?.raided?.entries).toEqual([
        { cardId: raid, fromZone: 'sidelined', raid: true },
      ]);
      await driver.pickTargets([decoy]);
      expect(driver.getImpactValue(raid)).toBe(1);
      expect(driver.getImpactValue(decoy)).toBe(0);
    },
  );

  it('attaches the resolving Event to the exact committed Raid', async () => {
    const { driver, raid, base, event, decoy } = await stageEffectRaid({
      type: 'placeUnder',
      sourceTarget: 'self',
      sourceRestrictions: {},
      destinationRestrictions: { targetField: 'self', zones: ['frontLine'] },
      destinationTarget: { type: 'savedResult', resultKey: 'raided' },
      visibility: 'private',
    });
    await driver.pickTargets([raid]);
    await driver.raidTarget(base);
    await driver.pickTargets([decoy]);
    expect(driver.findCard(raid)?.cardsUnder).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ gameCardId: event, visibility: 'private' }),
      ]),
    );
    expect(driver.findCard(decoy)?.cardsUnder ?? []).toEqual([]);
  });

  it('leaves the result empty when the optional Raid is skipped', async () => {
    const { driver, raid, decoy } = await stageEffectRaid(grantImpact);
    await driver.pickTargets([]);
    expect(driver.resolution?.completedActionResults?.raided?.entries).toEqual([]);
    await driver.pickTargets([decoy]);
    expect(driver.isInZone(raid, 'sidelined', '0')).toBe(true);
    expect(driver.getImpactValue(decoy)).toBe(0);
  });
});
