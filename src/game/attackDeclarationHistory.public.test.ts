import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

import { checkCondition } from './effectResolver/queries/checkCondition';
function makeAttackDriver(attackerName: string): GameTestDriver {
  const driver = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  driver.addCard(
    createTestCard({
      gameCardId: 'attacker',
      name: attackerName,
      apCost: 0,
      requiredEnergy: 0,
      power: 5000,
      restForDuration: 0,
    }),
    { id: 'attacker', zone: 'frontLine' },
  );
  driver.updateAvailableAp('0', 3);
  return driver;
}

describe('attack declaration history through GameTestDriver', () => {
  it.each([false, true])(
    'excludes only the attacking source from its own continuous check (prior attack: %s)',
    async (prior) => {
      const d = makeAttackDriver('Twin');
      d.addCard(
        createTestCard({
          name: 'Twin',
          restForDuration: 0,
          abilities: [
            {
              id: 'alone',
              timing: 'continuous',
              conditions: [
                {
                  type: 'historyCheck',
                  value: 'attackedThisTurn',
                  targetField: 'self',
                  restrictions: { excludeSource: true },
                  operator: '==',
                  count: 0,
                },
              ],
              actions: [{ type: 'gainKeyword', target: 'self', keyword: 'damageX', count: 2 }],
            },
          ],
        }),
        { id: 'source', zone: 'frontLine' },
      );
      if (prior) await d.resolveDirectAttack('attacker', 0);
      await d.attack('source');
      expect(d.G.combatState.lifeToTarget).toBe(prior ? 1 : 2);
    },
  );

  it('records a matching public attack with event-time identity', async () => {
    const driver = makeAttackDriver('Kamen Rider OOO Tajador');

    await driver.resolveDirectAttack('attacker', 0);

    expect(driver.G.turnHistory.events).toContainEqual({
      type: 'attackDeclared',
      attackerId: 'attacker',
      playerId: '0',
      attackerZone: 'frontLine',
      cardSnapshot: expect.objectContaining({ name: 'Kamen Rider OOO Tajador' }),
    });
  });

  it('records nonmatching attacks as events without making them matching history', async () => {
    const driver = makeAttackDriver('Kamen Rider Build');

    await driver.resolveDirectAttack('attacker', 0);

    for (const name of ['Kamen Rider Build', 'Kamen Rider OOO Tajador']) {
      expect(
        checkCondition(
          driver.G,
          {
            type: 'historyCheck',
            value: 'attackedThisTurn',
            targetField: 'self',
            restrictions: { name },
          },
          'attacker',
          '0',
        ),
      ).toBe(name === 'Kamen Rider Build');
    }
    const declaration = driver.G.turnHistory.events.find(
      (event) => event.type === 'attackDeclared',
    );
    expect(declaration).toMatchObject({ attackerId: 'attacker', playerId: '0' });
    expect(
      declaration && declaration.type === 'attackDeclared' && declaration.cardSnapshot.name,
    ).not.toContain('OOO');
  });

  it.each([
    ['frontLine', 'energyLine'],
    ['energyLine', 'frontLine'],
    ['energyLine', 'sidelined'],
  ] as const)(
    'uses a declaration from %s for the next attack’s damage after the attacker moves to %s',
    async (from, to) => {
      const driver = new GameTestDriver(undefined, { stage: 'combat', turn: 3 });
      driver.setTurn('0').setLife('0', 5).setLife('1', 5);
      const first = driver.addCard(
        createTestCard({
          restForDuration: 0,
          keywords: { attackFromEnergyLine: { name: 'attackFromEnergyLine', value: 1 } },
          abilities: [
            {
              id: 'move-after-attacking',
              timing: 'onAttackEnd',
              actions: [{ type: 'moveToZone', target: 'self', destinationZone: to }],
            },
          ],
        }),
        { id: 'first-attacker', zone: from },
      );
      const second = driver.addCard(
        createTestCard({
          restForDuration: 0,
          abilities: [
            {
              id: 'damage-before-an-energy-line-attack',
              timing: 'continuous',
              conditions: [
                {
                  type: 'historyCheck',
                  value: 'attackedThisTurn',
                  from: 'energyLine',
                  targetField: 'self',
                  operator: '==',
                  count: 0,
                },
              ],
              actions: [{ type: 'gainKeyword', target: 'self', keyword: 'damageX', count: 2 }],
            },
          ],
        }),
        { id: 'next-attacker', zone: 'frontLine' },
      );

      await driver.resolveDirectAttack(first, 0);
      expect(driver.isInZone(first, to, '0')).toBe(true);
      expect(driver.G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'attackDeclared',
          attackerId: first,
          playerId: '0',
          attackerZone: from,
        }),
      );

      await driver.attack(second);
      const expectedDamage = from === 'frontLine' ? 2 : 1;
      expect(driver.G.combatState.lifeToTarget).toBe(expectedDamage);
      const targeted = driver.field('1').life.slice(0, expectedDamage);
      for (const life of targeted) await driver.targetLife(life.gameCardId);
      expect(driver.field('1').life).toHaveLength(4 - expectedDamage);
    },
  );
});
