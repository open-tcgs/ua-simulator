import { describe, expect, it } from 'vitest';
import { CardAbilitySchema, type CardAbility } from '@core-types';
import { createTestCard, GameTestDriver } from './test';
import { canActivateAbility } from './effectResolver/queries/canActivateAbility';
import { captureRaidDispatchState } from './effectResolver/queries/getRaidTriggerBase';

const observerAbility: CardAbility = {
  id: 'covered-observer-draw',
  timing: 'onPlayed',
  oncePerTurn: true,
  conditions: [{ type: 'isNotSource' }, { type: 'zoneCheck', value: 'frontLine' }],
  actions: [{ type: 'draw', count: 1 }],
};

function setup(ability = observerAbility) {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.field('0').hand = [];
  driver.field('0').deck = [];
  const observer = driver.addCard(
    createTestCard({ name: 'Observer', abilities: [structuredClone(ability)] }),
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
  it.each(['hand', 'queued', 'normal play'] as const)(
    'observes only while the outgoing top remains on the field (%s)',
    async (entry) => {
      const driver = new GameTestDriver();
      driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
      driver.field('0').hand = [];
      driver.field('0').deck = [];
      const original = createTestCard({
        gameCardId: 'original',
        name: 'Original',
        visibility: 'public',
      });
      const outgoing = driver.addCard(
        createTestCard({
          name: 'Outgoing Raid',
          isRaided: true,
          raidedCard: original.gameCardId,
          cardsUnder: [original],
          abilities: [
            {
              ...observerAbility,
              conditions: [
                ...observerAbility.conditions!,
                {
                  type: 'triggeringCardMatch',
                  restrictions: { name: 'Incoming Raid' },
                },
              ],
            },
          ],
        }),
        { zone: 'frontLine', id: 'outgoing' },
      );
      const incoming = driver.addCard(
        createTestCard({
          name: 'Incoming Raid',
          raidTargets: ['Original'],
          steppedRaidTargets: ['Outgoing Raid'],
          keywords: { raid: { name: 'raid', value: 1 } },
        }),
        { zone: entry === 'queued' ? 'sidelined' : 'hand', id: 'incoming' },
      );
      driver.addCard(createTestCard(), { zone: 'deck', id: 'observer-draw' });
      if (entry === 'normal play') {
        await driver.playCard(incoming, 'frontLine');
        expect(driver.findCard(incoming)?.isRaided).toBeFalsy();
        expect(driver.isInZone('observer-draw', 'hand', '0')).toBe(true);
        return;
      }
      if (entry === 'hand') {
        await driver.raidCard(incoming, outgoing, 'frontLine');
      } else {
        const event = driver.addCard(
          createTestCard({
            type: 'event',
            abilities: [
              {
                id: 'effect-stepped-raid',
                timing: 'onPlayed',
                actions: [
                  {
                    type: 'playCard',
                    target: 'choice',
                    zones: ['sidelined'],
                    restrictions: { name: 'Incoming Raid' },
                    minSelection: 1,
                    maxSelection: 1,
                    raid: true,
                    raidOptions: { baseTarget: 'choice' },
                  },
                ],
              },
            ],
          }),
          { zone: 'hand' },
        );
        await driver.playCard(event, 'frontLine');
        await driver.pickTargets([incoming]);
        expect(driver.isInZone('observer-draw', 'deck', '0')).toBe(true);
        await driver.raidTarget(outgoing);
      }

      const top = driver.findCard(incoming);
      expect(top?.raidedCard).toBe(original.gameCardId);
      expect(top?.cardsUnder).toContainEqual(
        expect.objectContaining({
          gameCardId: outgoing,
          visibility: 'private',
        }),
      );
      expect(driver.isInZone('observer-draw', 'deck', '0')).toBe(true);
    },
  );

  it('uses the original trigger line and the current direct Raid base for different checks', async () => {
    const ability: CardAbility = {
      ...observerAbility,
      triggerZones: ['frontLine'],
      conditions: [{ type: 'isNotSource' }, { type: 'zoneCheck', value: 'raidBase' }],
    };
    const { driver, observer, raid } = setup(ability);
    await driver.raidCard(raid, observer, 'frontLine');
    expect(driver.findCard(raid)?.raidedCard).toBe(observer);
    expect(driver.field('0').deck).toHaveLength(1);
  });

  it('uses the captured trigger line in the public activation query', async () => {
    const ability: CardAbility = { ...observerAbility, triggerZones: ['frontLine'] };
    const { driver, observer, raid } = setup({ ...ability, conditions: [{ type: 'isSource' }] });
    await driver.raidCard(raid, observer, 'frontLine');

    const context = {
      playerId: '0',
      triggeringCardId: raid,
      completedRaidCardId: raid,
      raidObserverOrigin: {
        cardId: observer,
        zone: 'frontLine' as const,
        abilityIds: [ability.id],
      },
    };
    expect(canActivateAbility(driver.G, ability, observer, '0', context)).toBe(true);
    expect(
      canActivateAbility(driver.G, ability, observer, '0', {
        ...context,
        raidObserverOrigin: { ...context.raidObserverOrigin, zone: 'energyLine' },
      }),
    ).toBe(false);
  });

  it.each([false, true])(
    'preserves legacy combined observer eligibility when covered (used: %s)',
    async (used) => {
      const ability = CardAbilitySchema.parse({
        ...observerAbility,
        id: 'observer-raid-activation',
        description: 'Raid: Switch to active. When Played: Draw a card.',
        actions: [
          { type: 'switchState', target: 'self', state: 'active' },
          ...observerAbility.actions,
        ],
      });
      const { driver, observer, ordinary, raid } = setup(ability);
      if (used) {
        await driver.playCard(ordinary, 'frontLine');
        expect(driver.field('0').deck).toHaveLength(1);
        expect(driver.G.turnHistory.usedAbilities).toContain('observer-when-played');
      }
      expect(
        captureRaidDispatchState(driver.G, driver.findCard(observer)!).observerAbilityIds,
      ).toEqual(used ? [] : ['observer-when-played']);

      await driver.raidCard(raid, observer, 'frontLine');

      expect(driver.findCard(raid)?.raidedCard).toBe(observer);
      expect(driver.field('0').deck).toHaveLength(1);
    },
  );

  it('offers the full printed text for a covered saved observer', async () => {
    const description = 'Draw a card with a [When Played] ability in the deck.';
    const ability = CardAbilitySchema.parse({
      ...observerAbility,
      id: 'observer-raid-activation',
      description: 'Raid: Switch to active. [When Played] ' + description,
      optional: true,
      actions: [
        { type: 'switchState', target: 'self', state: 'active' },
        ...observerAbility.actions,
      ],
    });
    const { driver, observer, raid } = setup(ability);

    expect((await driver.raidCard(raid, observer, 'frontLine')).applied).toBe(true);

    expect(driver.resolution?.ability).toMatchObject({ id: 'observer-when-played', description });
  });

  it.each([false, true])(
    'resets a covered observer when de-Raid promotes it (legacy: %s)',
    async (legacy) => {
      const ability = legacy
        ? CardAbilitySchema.parse({
            ...observerAbility,
            id: 'observer-raid-activation',
            description: 'Raid: Switch to active. When Played: Draw a card.',
            actions: [
              { type: 'switchState', target: 'self', state: 'active' },
              ...observerAbility.actions,
            ],
          })
        : observerAbility;
      const usageId = legacy ? 'observer-when-played' : observerAbility.id;
      const { driver, observer, ordinary, raid } = setup(ability);
      const source = driver.addCard(
        createTestCard({
          abilities: [
            {
              id: 'return-raid-top',
              timing: 'activateMain',
              actions: [
                {
                  type: 'deRaid',
                  target: 'choice',
                  destinationZone: 'hand',
                  restrictions: { zones: ['frontLine'], targetField: 'self', isRaided: true },
                },
              ],
            },
          ],
        }),
        { zone: 'energyLine' },
      );

      expect((await driver.raidCard(raid, observer, 'frontLine')).applied).toBe(true);
      expect(driver.field('0').deck).toHaveLength(1);
      expect(driver.G.turnHistory.usedAbilities).toContain(usageId);

      expect((await driver.activateMainAbility(source, 'return-raid-top')).applied).toBe(true);
      expect((await driver.pickTargets([raid])).applied).toBe(true);
      expect(driver.isInZone(observer, 'frontLine', '0')).toBe(true);
      expect(driver.isInZone(raid, 'hand', '0')).toBe(true);
      const usageAfterPromotion = [...driver.G.turnHistory.usedAbilities];

      expect((await driver.playCard(ordinary, 'frontLine')).applied).toBe(true);
      expect({ usageAfterPromotion, remainingDraws: driver.field('0').deck.length }).toEqual({
        usageAfterPromotion: expect.not.arrayContaining([usageId]),
        remainingDraws: 0,
      });
    },
  );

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
