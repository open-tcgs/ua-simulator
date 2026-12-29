import { createTestCard, createTestField, createTestGameState, GameTestDriver } from './test';
import { describe, expect, it } from 'vitest';

function createDriver(availableAp: number, playCost: number) {
  const driver = new GameTestDriver(
    undefined,
    createTestGameState({
      setupComplete: true,
      stage: 'main',
      playerField: createTestField({
        hand: [],
        deck: Array.from({ length: 5 }, (_, index) =>
          createTestCard({ gameCardId: `deck-${index}` }),
        ),
      }),
    }),
  )
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5)
    .updateAvailableAp('0', availableAp)
    .updateAvailableAp('1', 3);
  const site = driver.addCard(
    createTestCard({
      type: 'site',
      name: "Lycagon's Curse",
      restForDuration: 0,
      abilities: [
        {
          id: 'draw-active-ap',
          timing: 'activateMain',
          cost: { resting: true, placeFromHandToSideline: true, sidelineSelf: true },
          actions: [
            {
              type: 'draw',
              dynamicCount: { source: 'apCount', state: 'active', baseValue: 0, perCount: 1 },
            },
          ],
        },
      ],
    }),
    { id: 'site', zone: 'energyLine', player: '0' },
  );
  const played = driver.addCard(createTestCard({ requiredEnergy: 0, apCost: playCost }), {
    id: 'played-to-spend-ap',
    zone: 'hand',
    player: '0',
  });
  const discard = driver.addCard(createTestCard(), {
    id: 'activation-cost',
    zone: 'hand',
    player: '0',
  });
  return { driver, site, played, discard };
}

describe('active AP draw through public moves', () => {
  it.each([
    { availableAp: 3, spentAp: 1, draws: 2 },
    { availableAp: 2, spentAp: 1, draws: 1 },
    { availableAp: 2, spentAp: 2, draws: 0 },
  ])(
    'draws $draws after spending $spentAp of $availableAp AP',
    async ({ availableAp, spentAp, draws }) => {
      const { driver, site, played, discard } = createDriver(availableAp, spentAp);
      await driver.playCard(played, 'frontLine');
      expect(driver.field('0').apAvailable).toBe(draws);
      expect(driver.field('1').apAvailable).toBe(3);

      await driver.activateMainAbility(site);
      await driver.waitForActivePlayerStage('0', 'pickAbilityTarget');
      await driver.pickTargets([discard]);

      expect(driver.isInZone(discard, 'sidelined', '0')).toBe(true);
      expect(driver.isInZone(site, 'sidelined', '0')).toBe(true);
      expect(driver.field('0').hand).toHaveLength(draws);
      expect(driver.field('0').deck).toHaveLength(5 - draws);
      expect(
        driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn'),
      ).toMatchObject(draws === 0 ? [] : [{ playerId: '0', reason: 'ability', count: draws }]);
    },
  );
});
