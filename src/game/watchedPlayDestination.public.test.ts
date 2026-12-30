import { createTestCard, GameTestDriver } from './test';
import { describe, expect, it } from 'vitest';

const watchedName = 'Watched Character';

function setup(watcherLine: 'frontLine' | 'energyLine', destination = 'otherLine') {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const watcher = driver.addCard(
    createTestCard({
      abilities: [
        {
          id: 'watch-opposite-line-play',
          timing: 'onPlayed',
          optional: true,
          conditions: [
            { type: 'isNotSource' },
            {
              type: 'triggeringCardMatch',
              restrictions: { name: watchedName, type: 'character', targetField: 'self' },
            },
            { type: 'zoneCheck', checkProperty: 'destinationZone', value: destination },
          ],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'otherLine' }],
        },
      ],
    }),
    { id: 'watcher', zone: watcherLine },
  );
  return { driver, watcher };
}

describe('exact play destinations through public moves', () => {
  it.each(['otherLine', 'frontLine'])(
    'matches a normal hand play through destinationZone=%s',
    async (destination) => {
      const { driver, watcher } = setup('energyLine', destination);
      const watched = createTestCard({ name: watchedName, requiredEnergy: 0 });
      const sameLine = driver.addCard(watched, { id: 'same-line-play', zone: 'hand' });
      const oppositeLine = driver.addCard(watched, { id: 'opposite-line-play', zone: 'hand' });
      driver.addCard(watched, { id: 'opposite-line-decoy', zone: 'frontLine' });
      const wrongName = driver.addCard(createTestCard({ requiredEnergy: 0 }), { zone: 'hand' });

      await driver.playCard(sameLine, 'energyLine');
      expect(driver.resolution).toBeUndefined();
      await driver.playCard(wrongName, 'frontLine');
      expect(driver.resolution).toBeUndefined();
      await driver.playCard(oppositeLine, 'frontLine');
      expect(driver.resolution?.sourceCardId).toBe(watcher);
      await driver.confirmOptional(true);
      expect(driver.isInZone(watcher, 'frontLine', '0')).toBe(true);
    },
  );

  it('uses the committed destination of a play by another ability', async () => {
    const { driver, watcher } = setup('frontLine');
    const watched = driver.addCard(createTestCard({ name: watchedName, requiredEnergy: 0 }), {
      zone: 'hand',
    });
    const enabler = driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'play-a-character',
            timing: 'activateMain',
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                zones: ['hand'],
                destinationZone: 'energyLine',
                restrictions: { name: watchedName },
              },
            ],
          },
        ],
      }),
      { zone: 'frontLine' },
    );
    await driver.activateMainAbility(enabler);
    await driver.pickTargets([watched]);
    expect(driver.isInZone(watched, 'energyLine', '0')).toBe(true);
    expect(driver.resolution?.sourceCardId).toBe(watcher);
    await driver.confirmOptional(true);
    expect(driver.isInZone(watcher, 'energyLine', '0')).toBe(true);
  });

  it('does not activate for a same-named card played by the opposing player', async () => {
    const { driver, watcher } = setup('frontLine');
    driver.setTurn('1').updateAvailableAp('1', 3);
    const watched = driver.addCard(createTestCard({ name: watchedName, requiredEnergy: 0 }), {
      zone: 'hand',
      player: '1',
    });
    await driver.playCard(watched, 'energyLine');
    expect(driver.isInZone(watched, 'energyLine', '1')).toBe(true);
    expect(driver.resolution).toBeUndefined();
    expect(driver.isInZone(watcher, 'frontLine', '0')).toBe(true);
  });

  it.each(['frontLine', 'energyLine'] as const)(
    'checks the Raid entry line after the watched character moves, watcher on %s',
    async (watcherLine) => {
      const { driver, watcher } = setup(watcherLine);
      const base = driver.addCard(createTestCard({ name: 'Raid Base' }), { zone: 'energyLine' });
      const watched = driver.addCard(
        createTestCard({
          name: watchedName,
          requiredEnergy: 0,
          raidTargets: ['Raid Base'],
          keywords: { raid: { name: 'raid', value: 1 } },
          abilities: [
            {
              id: 'watched-raid-activation',
              timing: 'onPlayed',
              conditions: [{ type: 'isRaided' }],
              actions: [{ type: 'switchState', target: 'self', state: 'active' }],
              choices: [
                {
                  id: 'move-to-front',
                  description: 'Move to the Front Line.',
                  actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
                },
                { id: 'stay-in-energy', description: 'Stay in the Energy Line.', actions: [] },
              ],
            },
          ],
        }),
        { id: 'watched-raid', zone: 'hand' },
      );

      await driver.raidCard(watched, base, 'energyLine');
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({ type: 'playedCard', cardId: watched, zone: 'energyLine' }),
      );
      expect(driver.resolution?.sourceCardId).toBe(watched);
      await driver.pickChoice('move-to-front');
      expect(driver.isInZone(watched, 'frontLine', '0')).toBe(true);
      if (watcherLine === 'frontLine') {
        expect(driver.resolution?.sourceCardId).toBe(watcher);
        await driver.confirmOptional(true);
      } else {
        expect(driver.resolution).toBeUndefined();
      }
      expect(driver.isInZone(watcher, 'energyLine', '0')).toBe(true);
    },
  );
});
