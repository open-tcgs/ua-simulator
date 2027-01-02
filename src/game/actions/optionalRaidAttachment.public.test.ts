import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from '../../types/actions/schemas';
import { createTestCard, GameTestDriver } from '../test';

type AttachmentMode = 'accept' | 'target' | 'opponentChoice' | 'mixed';

function attachesItself(mode: AttachmentMode): boolean {
  return mode === 'accept' || mode === 'mixed';
}

function observerAbility(mode: AttachmentMode) {
  const target = mode === 'opponentChoice' ? 'opponentChoice' : 'choice';
  const putUnder = {
    type: 'placeUnder',
    destinationTarget: 'triggeringCard',
    visibility: 'private',
    destinationRestrictions: { zones: ['frontLine'], isRaided: true },
  };
  return CardAbilitySchema.parse({
    id: 'optional-raid-attachment',
    timing: 'onPlayed',
    optional: true,
    namedOPT: 'raid-attachment',
    ...((mode === 'opponentChoice' || mode === 'mixed') && { confirmOptionalBeforeActions: true }),
    conditions: [
      { type: 'isNotSource' },
      { type: 'triggeringCardMatch', restrictions: { isRaided: true, targetField: 'self' } },
    ],
    actions: attachesItself(mode)
      ? [
          ...(mode === 'mixed'
            ? [
                {
                  ...putUnder,
                  target: 'choice',
                  sourceRestrictions: { zones: ['sidelined'] },
                  conditions: [{ type: 'never' }],
                },
              ]
            : []),
          { ...putUnder, sourceTarget: 'self', sourceRestrictions: { zones: ['energyLine'] } },
          { type: 'draw', count: 2, executeIfCount: { operator: '>', value: 0 } },
        ]
      : [
          {
            ...putUnder,
            target,
            count: 1,
            sourceRestrictions: { zones: ['hand'], name: 'Unavailable' },
            conditions: [{ type: 'never' }],
          },
          {
            ...putUnder,
            target,
            count: 1,
            sourceRestrictions:
              mode === 'opponentChoice'
                ? { zones: ['under'], name: 'Pilot', targetField: 'opponent' }
                : { zones: ['sidelined'], name: 'Pilot' },
          },
        ],
  });
}

const onPlayed = CardAbilitySchema.parse({
  id: 'raid-own-on-play',
  timing: 'onPlayed',
  conditions: [{ type: 'isSource' }, { type: 'isRaided' }],
  actions: [{ type: 'draw', count: 1 }],
});

async function raidAndOrder(driver: GameTestDriver, top: string, base: string, first: string) {
  expect((await driver.raidCard(top, base, 'frontLine')).applied).toBe(true);
  await driver.waitForActivePlayerStage('0', 'orderTriggers');
  const triggerIndex = driver.G.triggerBuffer.findIndex((entry) => entry.sourceCardId === first);
  expect(triggerIndex).toBeGreaterThanOrEqual(0);
  const indices = driver.G.triggerBuffer.map((_, index) => index);
  expect(
    (
      await driver.chooseTriggerOrder([
        triggerIndex,
        ...indices.filter((index) => index !== triggerIndex),
      ])
    ).applied,
  ).toBe(true);
}

async function acceptAttachment(driver: GameTestDriver, mode: AttachmentMode, pilot: string) {
  if (mode === 'opponentChoice') expect((await driver.confirmOptional(true)).applied).toBe(true);
  const result = attachesItself(mode)
    ? await driver.confirmOptional(true)
    : await driver.pickTargets([pilot]);
  expect(result.applied).toBe(true);
}
function addPilots(driver: GameTestDriver, mode: AttachmentMode) {
  const pilots = ['pilot', 'next-pilot'].map((gameCardId) =>
    createTestCard({ gameCardId, name: 'Pilot', visibility: 'public' }),
  );
  if (mode === 'opponentChoice') {
    driver.addCard(createTestCard({ name: 'Pilot carrier', cardsUnder: pilots }), {
      id: 'pilot-carrier',
      zone: 'energyLine',
      player: '1',
    });
  } else {
    for (const pilot of pilots) {
      driver.addCard(pilot, { id: pilot.gameCardId, zone: 'sidelined' });
    }
  }
  return pilots.map((pilot) => pilot.gameCardId);
}
describe('optional completed-Raid attachment usage', () => {
  it.each(['accept', 'target', 'opponentChoice', 'mixed'] as const)(
    'commits on %s, shares the limit, and resets on the next turn',
    async (mode) => {
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
      driver.field('0').hand = [];
      driver.field('0').deck = [];
      const observer = createTestCard({ name: 'Observer', abilities: [observerAbility(mode)] });
      const firstObserver = driver.addCard(observer, { id: 'first-observer', zone: 'energyLine' });
      const secondObserver = driver.addCard(observer, {
        id: 'second-observer',
        zone: 'energyLine',
      });
      const bases = ['first', 'second', 'next'].map((id) =>
        driver.addCard(createTestCard({ name: 'Base' }), { id, zone: 'frontLine' }),
      );
      const tops = bases.map((base) =>
        driver.addCard(
          createTestCard({
            name: 'Raid',
            requiredEnergy: 0,
            apCost: 1,
            abilities: [onPlayed],
            raidTargets: ['Base'],
            keywords: { raid: { name: 'raid', value: 1 } },
          }),
          { id: base + '-raid', zone: 'hand' },
        ),
      );
      const [pilot, nextPilot] = addPilots(driver, mode);
      for (let index = 0; index < 8; index += 1) {
        driver.addCard(createTestCard(), { id: 'draw-' + index, zone: 'deck' });
      }

      await raidAndOrder(driver, tops[0], bases[0], tops[0]);
      expect(driver.field('0').hand).toHaveLength(3);
      for (const id of [firstObserver, secondObserver]) {
        expect(driver.resolution?.sourceCardId).toBe(id);
        expect((await driver.skipAbility()).applied).toBe(true);
      }
      expect(driver.G.turnHistory.usedNamedAbilities).toEqual([]);
      expect(driver.findCard(tops[0])?.cardsUnder?.map((card) => card.gameCardId)).toEqual([
        bases[0],
      ]);

      await raidAndOrder(driver, tops[1], bases[1], firstObserver);
      await acceptAttachment(driver, mode, pilot);
      expect(driver.G.turnHistory.usedNamedAbilities).toEqual(['0:raid-attachment']);
      expect(driver.stage).toBe('main');
      expect(driver.field('0').hand).toHaveLength(attachesItself(mode) ? 5 : 3);
      expect(driver.findCard(tops[1])?.cardsUnder).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            gameCardId: attachesItself(mode) ? firstObserver : pilot,
            visibility: 'private',
          }),
        ]),
      );
      expect(driver.isInZone(secondObserver, 'energyLine', '0')).toBe(true);

      await driver.advanceTurn('0');
      await driver.advanceTurn('1');
      expect(driver.G.turnHistory.usedNamedAbilities).toEqual([]);
      await raidAndOrder(driver, tops[2], bases[2], secondObserver);
      await acceptAttachment(driver, mode, nextPilot);
      expect(driver.G.turnHistory.usedNamedAbilities).toEqual(['0:raid-attachment']);
      expect(driver.stage).toBe('main');
    },
  );
});
