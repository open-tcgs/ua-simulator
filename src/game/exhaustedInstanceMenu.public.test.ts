import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';
import type { CardAbility } from '../types/actions/publicTypes';

const boostOptions = [
  { id: 'first', amount: 1000 },
  { id: 'second', amount: 2000 },
  { id: 'third', amount: 3000 },
];

const menu: CardAbility = {
  id: 'pay-rest-to-choose',
  timing: 'activateMain',
  actions: [],
  cost: { resting: true },
  choices: boostOptions.map(({ id, amount }) => ({
    id,
    description: `Gain ${amount} BP this turn.`,
    oncePerTurn: true,
    actions: [{ type: 'modifyBP', target: 'self', amount, duration: 'turn' }],
  })),
};

function setup() {
  const field = (player: string) =>
    createTestField({
      deck: Array.from({ length: 8 }, (_, index) =>
        createTestCard({ gameCardId: `deck-${player}-${index}` }),
      ),
    });
  const driver = new GameTestDriver(undefined, {
    turn: 3,
    playerField: field('0'),
    playerTwoField: field('1'),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  const watcher = createTestCard({
    power: 1000,
    restForDuration: 0,
    abilities: [
      menu,
      {
        id: 'ready-on-own-draw',
        timing: 'onOwnAbilityDraw',
        conditions: [{ type: 'duringYourTurn' }, { type: 'triggerPhase', value: 'main' }],
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      },
    ],
  });
  const first = driver.addCard(watcher, { id: 'first-copy', zone: 'frontLine' });
  const other = driver.addCard(watcher, { id: 'other-copy', zone: 'frontLine' });
  const drawer = driver.addCard(
    createTestCard({
      abilities: [
        { id: 'own-draw', timing: 'activateMain', actions: [{ type: 'draw', count: 1 }] },
      ],
    }),
    { id: 'drawer', zone: 'energyLine' },
  );
  return { driver, first, other, drawer };
}

describe('mandatory instance-scoped Activate Main menus', () => {
  it('pays only the first three activation costs and rejects the exhausted copy before resting it', async () => {
    const { driver, first, other, drawer } = setup();
    await driver.activateMainAbility(first, menu.id);
    await driver.pickChoice('first');
    expect(driver.getPower(first)).toBe(2000);
    expect(driver.findCard(first)?.restForDuration).toBe(1);

    await driver.activateMainAbility(drawer, 'own-draw');
    await driver.activateMainAbility(first, menu.id);
    await driver.pickChoice('second');
    expect(driver.getPower(first)).toBe(4000);

    await driver.activateMainAbility(drawer, 'own-draw');
    await driver.activateMainAbility(first, menu.id);
    expect(driver.getPower(first)).toBe(7000);
    await driver.activateMainAbility(drawer, 'own-draw');
    expect(driver.findCard(first)?.restForDuration).toBe(0);

    const eventCount = driver.G.turnHistory.events.length;
    const applied = await driver.activateMainAbility(first, menu.id).then(
      (result) => result.applied,
      () => false,
    );
    expect({
      applied,
      restForDuration: driver.findCard(first)?.restForDuration,
      addedEvents: driver.G.turnHistory.events.slice(eventCount).map((event) => event.type),
    }).toEqual({ applied: false, restForDuration: 0, addedEvents: [] });

    await driver.activateMainAbility(other, menu.id);
    await driver.pickChoice('first');
    expect(driver.getPower(other)).toBe(2000);
  });

  it('allows an unused option on a second physical copy and clears used options on the next turn', async () => {
    const { driver, first, other } = setup();
    await driver.activateMainAbility(first, menu.id);
    await driver.pickChoice('first');
    await driver.activateMainAbility(other, menu.id);
    await driver.pickChoice('first');
    expect(driver.getPower(first)).toBe(2000);
    expect(driver.getPower(other)).toBe(2000);

    await driver.advanceTurn('0');
    await driver.advanceTurn('1');
    await driver.waitForActivePlayerStage('0', 'main');
    expect(driver.getPower(first)).toBe(1000);
    await driver.activateMainAbility(first, menu.id);
    await driver.pickChoice('first');
    expect(driver.getPower(first)).toBe(2000);
  });
});
