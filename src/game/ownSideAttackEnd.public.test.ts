import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';
import type { CardCondition } from '@core-types';
import { createOnTriggerSpecialAbility } from './abilities';

const ownAttack: CardCondition = { type: 'triggeringCardMatch', attackingPlayer: 'self' };

function setup(attackingPlayer: '0' | '1' = '0') {
  const driver = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
  driver.setTurn(attackingPlayer).setLife('0', 5).setLife('1', 5);
  return driver;
}

function addObserver(
  driver: GameTestDriver,
  conditions: CardCondition[],
  player: '0' | '1' = '0',
  optional = false,
): string {
  return driver.addCard(
    createTestCard({
      restForDuration: 0,
      keywords: { attackFromEnergyLine: { name: 'attackFromEnergyLine', value: 1 } },
      abilities: [
        {
          id: 'move-at-attack-end',
          timing: 'onAttackEnd',
          optional,
          conditions: [{ type: 'zoneCheck', value: 'energyLine' }, ...conditions],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'frontLine' }],
        },
      ],
    }),
    { id: `observer-${player}`, zone: 'energyLine', player },
  );
}

function addFrontAttacker(driver: GameTestDriver, player: '0' | '1'): string {
  return driver.addCard(createTestCard({ restForDuration: 0 }), {
    id: `attacker-${player}`,
    zone: 'frontLine',
    player,
  });
}

describe('own-side Attack End observers through public moves', () => {
  it.each(['self', 'ally'] as const)(
    'an Energy Line observer sees its side’s first %s attack',
    async (who) => {
      const driver = setup('1');
      const observer = addObserver(
        driver,
        [ownAttack, { type: 'attackCount', targetField: 'self', operator: '==', value: 1 }],
        '1',
        true,
      );
      const attacker = who === 'self' ? observer : addFrontAttacker(driver, '1');

      await driver.attack(attacker, '1');
      expect(driver.isInZone(observer, 'energyLine', '1')).toBe(true);
      await driver.targetLife(0, '0');
      expect(driver.isInZone(observer, 'energyLine', '1')).toBe(true);
      expect((await driver.confirmOptional(true, '1')).applied).toBe(true);

      expect(driver.isInZone(observer, 'frontLine', '1')).toBe(true);
      expect(driver.field('0').life).toHaveLength(4);
    },
  );

  it('ignores an opponent declaration even while the observer is eligible on Energy', async () => {
    const driver = setup('1');
    const observer = addObserver(driver, [ownAttack]);
    const attacker = addFrontAttacker(driver, '1');

    await driver.resolveDirectAttack(attacker, 0, { attacker: '1' });

    expect(driver.isInZone(observer, 'energyLine', '0')).toBe(true);
    expect(driver.field('0').life).toHaveLength(4);
  });

  it('uses the committed attacking side after a Life trigger sidelines the attacker', async () => {
    const driver = setup();
    const observer = addObserver(driver, [ownAttack]);
    const opponentObserver = addObserver(driver, [ownAttack], '1');
    const attacker = addFrontAttacker(driver, '0');
    const trigger = driver.addCard(
      createTestCard({ abilities: [createOnTriggerSpecialAbility('special-life')] }),
      { id: 'special-life', player: '1', zone: 'life' },
    );

    await driver.attack(attacker, '0');
    await driver.targetLife(trigger, '1');
    expect(driver.isInZone(observer, 'energyLine', '0')).toBe(true);
    await driver.pickTarget(attacker, '1');
    await driver.confirmAbilityTargets('1');

    expect(driver.isInZone(attacker, 'sidelined', '0')).toBe(true);
    expect(driver.isInZone(observer, 'frontLine', '0')).toBe(true);
    expect(driver.isInZone(opponentObserver, 'energyLine', '1')).toBe(true);
  });

  it.each([
    { conditions: [], who: 'self', moves: true },
    { conditions: [], who: 'ally', moves: false },
    { conditions: [{ type: 'isNotSource' }], who: 'self', moves: false },
    { conditions: [{ type: 'isNotSource' }], who: 'ally', moves: true },
  ] satisfies { conditions: CardCondition[]; who: string; moves: boolean }[])(
    'preserves the legacy $who trigger for $conditions (moves=$moves)',
    async ({ conditions, who, moves }) => {
      const driver = setup();
      const observer = addObserver(driver, conditions);
      const attacker = who === 'self' ? observer : addFrontAttacker(driver, '0');

      await driver.resolveDirectAttack(attacker, 0);

      expect(driver.isInZone(observer, moves ? 'frontLine' : 'energyLine', '0')).toBe(true);
    },
  );
});
