import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import { CardAbilitySchema } from '../types/actions/schemas';

function setup() {
  const driver = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  return driver;
}

function addCombatant(driver: GameTestDriver, id: string, power: number, player: '0' | '1' = '0') {
  return driver.addCard(createTestCard({ power, restForDuration: 0 }), {
    id,
    player,
    zone: 'frontLine',
  });
}

function addLeaver(
  driver: GameTestDriver,
  destinationZone: 'energyLine' | 'removal',
  onlyAfterLoss = true,
) {
  return driver.addCard(
    createTestCard({
      power: 1000,
      restForDuration: 0,
      abilities: [
        {
          id: 'move-after-this-battle-loss',
          timing: 'onAttackEnd',
          conditions: onlyAfterLoss ? [{ type: 'battleResult', value: 'loss' }] : [],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone }],
        },
      ],
    }),
    { id: 'first-attacker', zone: 'frontLine' },
  );
}

function addObserver(driver: GameTestDriver, player: '0' | '1' = '0', doubleAttack = false) {
  const ability = CardAbilitySchema.parse({
    id: 'bp-after-another-own-character-lost',
    timing: 'onAttack',
    conditions: [{ type: player === '0' ? 'isSource' : 'isNotSource' }],
    actions: [
      {
        type: 'modifyBP',
        target: 'self',
        amount: 1000,
        duration: 'turn',
        conditions: [
          {
            type: 'historyCheck',
            value: 'lostBattleThisTurn',
            targetField: 'self',
            restrictions: { excludeSource: true },
          },
        ],
      },
    ],
  });
  return driver.addCard(
    createTestCard({
      power: 3000,
      restForDuration: 0,
      abilities: [ability],
      keywords: doubleAttack ? { doubleAttack: { name: 'doubleAttack', value: 1 } } : {},
    }),
    { id: 'observer', player, zone: 'frontLine' },
  );
}

async function battle(driver: GameTestDriver, attacker: string, blocker: string) {
  await driver.attack(attacker);
  await driver.targetLife(0);
  await driver.declareBlock(blocker, '1');
}

function expectBattle(
  driver: GameTestDriver,
  attackerId: string,
  blockerId: string,
  result: 'win' | 'loss',
) {
  expect(driver.G.turnHistory.events).toContainEqual(
    expect.objectContaining({
      type: 'battleResolved',
      attackerId,
      blockerId,
      result,
      playerId: '0',
    }),
  );
}

describe('prior same-side battle losses through public moves', () => {
  it.each(['energyLine', 'removal'] as const)(
    'keeps the loss after the allied attacker moves to %s',
    async (destination) => {
      const driver = setup();
      const first = addLeaver(driver, destination);
      const second = addCombatant(driver, 'unblocked', 2000);
      const blocker = addCombatant(driver, 'opposing-blocker', 5000, '1');
      const observer = addObserver(driver);

      await battle(driver, first, blocker);
      expectBattle(driver, first, blocker, 'loss');
      expect(driver.isInZone(first, destination, '0')).toBe(true);
      await driver.resolveDirectAttack(second, 0);
      expect(driver.field('1').life).toHaveLength(4);

      await driver.resolveDirectAttack(observer, 0);
      expect(driver.getPower(observer)).toBe(4000);
    },
  );

  it('credits the blocker’s loss to its controller after a tied battle', async () => {
    const driver = setup();
    const first = addCombatant(driver, 'first-attacker', 5000);
    const second = addCombatant(driver, 'second-attacker', 5000);
    const blocker = addCombatant(driver, 'defeated-blocker', 5000, '1');
    const observer = addObserver(driver, '1');

    await battle(driver, first, blocker);
    expectBattle(driver, first, blocker, 'win');
    expect(driver.isInZone(blocker, 'sidelined', '1')).toBe(true);
    expect(driver.getPower(observer)).toBe(3000);

    await driver.resolveDirectAttack(second, 0);
    expect(driver.getPower(observer)).toBe(4000);
  });

  it('ignores earlier opposing losses, direct damage, and non-battle departures', async () => {
    const driver = setup();
    const first = addLeaver(driver, 'removal', false);
    const winner = addCombatant(driver, 'winner', 5000);
    const blocker = addCombatant(driver, 'defeated-opponent', 2000, '1');
    const observer = addObserver(driver);
    await driver.resolveDirectAttack(first, 0);
    expect(driver.isInZone(first, 'removal', '0')).toBe(true);

    await battle(driver, winner, blocker);
    expectBattle(driver, winner, blocker, 'win');
    await driver.resolveDirectAttack(observer, 0);
    expect(driver.field('1').life).toHaveLength(3);
    expect(driver.getPower(observer)).toBe(3000);
  });

  it('does not count the source’s earlier loss', async () => {
    const driver = setup();
    const observer = addObserver(driver, '0', true);
    const blocker = addCombatant(driver, 'opposing-blocker', 5000, '1');

    await battle(driver, observer, blocker);
    expectBattle(driver, observer, blocker, 'loss');
    expect(driver.findCard(observer)?.restForDuration).toBe(0);

    await driver.resolveDirectAttack(observer, 0);
    expect(driver.getPower(observer)).toBe(3000);
  });

  it('clears the previously qualifying loss when turns advance', async () => {
    const driver = setup();
    const first = addLeaver(driver, 'removal');
    const blocker = addCombatant(driver, 'opposing-blocker', 5000, '1');
    const observer = addObserver(driver);

    await battle(driver, first, blocker);
    await driver.advanceTurn('0');
    await driver.advanceTurn('1');
    expect(driver.G.turnHistory.events.some((event) => event.type === 'battleResolved')).toBe(
      false,
    );

    await driver.resolveDirectAttack(observer, 0);
    expect(driver.getPower(observer)).toBe(3000);
  });
});
