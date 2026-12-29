import { createTestCard, createTestField, createTestGameState, GameTestDriver } from './test';
import { describe, expect, it } from 'vitest';
import type { CardAbility } from '../types/actions/publicTypes';

function createDriver() {
  const deck = (player: string) =>
    Array.from({ length: 8 }, (_, index) =>
      createTestCard({ gameCardId: `deck-${player}-${index}` }),
    );
  return new GameTestDriver(
    undefined,
    createTestGameState({
      setupComplete: true,
      stage: 'main',
      playerField: createTestField({ hand: [], deck: deck('0') }),
      playerTwoField: createTestField({ hand: [], deck: deck('1') }),
    }),
  )
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5);
}

function addCharacter(driver: GameTestDriver, id: string, abilities: CardAbility[]) {
  return driver.addCard(createTestCard({ power: 1000, abilities }), { id, zone: 'frontLine' });
}

function addDrawer(driver: GameTestDriver, counts: readonly number[]) {
  return addCharacter(driver, 'drawer', [
    {
      id: 'draw',
      timing: 'activateMain',
      actions: counts.map((count) => ({ type: 'draw', count })),
    },
  ]);
}

function drawGate(id: string, count: number, targetField: 'self' | 'opponent'): CardAbility {
  return {
    id,
    timing: 'activateMain',
    conditions: [{ type: 'historyCheck', value: 'cardsDrawnThisTurn', targetField, count }],
    actions: [{ type: 'modifyBP', target: 'self', amount: 1000, duration: 'turn' }],
  };
}

describe('committed draw history through public moves', () => {
  it.each([
    { label: 'one draw of four', counts: [4] },
    { label: 'four draws of one', counts: [1, 1, 1, 1] },
  ])('opens the same 4000 BP selection after $label', async ({ counts }) => {
    const driver = createDriver();
    const drawer = addDrawer(driver, counts);
    const remover = addCharacter(driver, 'remover', [
      {
        id: 'draw-scaled-removal',
        timing: 'activateMain',
        conditions: [{ type: 'historyCheck', value: 'cardsDrawnThisTurn', count: 4 }],
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: {
              targetField: 'opponent',
              zones: ['frontLine'],
              minSelection: 1,
              maxSelection: 1,
              dynamicBpMax: {
                source: 'dynamicCount',
                count: { source: 'cardsDrawnThisTurn', baseValue: 0, perCount: 1000 },
              },
            },
          },
        ],
      },
    ]);
    const eligible = driver.addCard(createTestCard({ power: 4000 }), {
      id: 'in-range',
      zone: 'frontLine',
      player: '1',
    });
    const outOfRange = driver.addCard(createTestCard({ power: 4500 }), {
      id: 'out-of-range',
      zone: 'frontLine',
      player: '1',
    });

    await expect(driver.activateMainAbility(remover)).rejects.toThrow(/illegal/);
    await driver.activateMainAbility(drawer);
    expect(
      driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn'),
    ).toMatchObject(counts.map((count) => ({ count, playerId: '0', reason: 'ability' })));
    await driver.activateMainAbility(remover);
    expect(driver.resolution?.validTargets).toEqual([eligible]);
    await driver.pickTargets([eligible]);
    expect(driver.isInZone(eligible, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone(outOfRange, 'frontLine', '1')).toBe(true);
  });

  it('credits the player who draws and excludes deck-to-Life placement', async () => {
    const driver = createDriver();
    const drawer = addCharacter(driver, 'drawer', [
      {
        id: 'draw-for-opponent-and-add-life',
        timing: 'activateMain',
        actions: [
          { type: 'draw', targetPlayer: 'opponent', count: 2 },
          { type: 'draw', destinationZone: 'life', count: 1 },
        ],
      },
    ]);
    const observer = addCharacter(driver, 'observer', [
      drawGate('own-draw', 1, 'self'),
      drawGate('opponent-draw', 2, 'opponent'),
    ]);

    await driver.activateMainAbility(drawer);
    expect(driver.field('0').life).toHaveLength(6);
    expect(driver.field('1').hand).toHaveLength(2);
    expect(
      driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn'),
    ).toMatchObject([{ count: 2, playerId: '1', reason: 'ability' }]);
    await expect(driver.activateMainAbility(observer, 'own-draw')).rejects.toThrow(/illegal/);
    await driver.activateMainAbility(observer, 'opponent-draw');
    expect(driver.getPower(observer)).toBe(2000);
  });

  it('starts a fresh total each turn and counts the normal turn draw', async () => {
    const driver = createDriver();
    const drawer = addDrawer(driver, [3]);
    const observer = addCharacter(driver, 'observer', [drawGate('draw-four', 4, 'self')]);

    await driver.activateMainAbility(drawer);
    await driver.advanceTurn('0');
    await driver.waitForActivePlayerStage('1', 'main');
    await driver.advanceTurn('1');
    await driver.waitForActivePlayerStage('0', 'main');
    expect(
      driver.G.turnHistory.events.filter((event) => event.type === 'cardsDrawn'),
    ).toMatchObject([{ count: 1, playerId: '0', reason: 'turnStart' }]);
    await expect(driver.activateMainAbility(observer)).rejects.toThrow(/illegal/);
    await driver.activateMainAbility(drawer);
    await driver.activateMainAbility(observer);
    expect(driver.getPower(observer)).toBe(2000);
  });
});
