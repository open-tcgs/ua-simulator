import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

async function enterSuoBlock(paymentCopies: number) {
  const driver = new GameTestDriver();
  driver.setTurn('1').setLife('0', 5).setLife('1', 5).updateAvailableAp('1', 1);
  const base = driver.addCard(createTestCard({ name: 'Hayato Suo' }), {
    player: '1',
    zone: 'frontLine',
  });
  const suo = driver.addCard(
    createTestCard({
      name: 'Hayato Suo',
      power: 4000,
      restForDuration: 0,
      raidTargets: ['Hayato Suo'],
      keywords: { raid: { name: 'raid', value: 1 } },
      abilities: [
        {
          id: 'wbk-061-when-blocking',
          timing: 'whenBlocking',
          optional: true,
          confirmOptionalBeforeActions: true,
          conditions: [{ type: 'isRaided' }, { type: 'isSource' }],
          actions: [
            {
              type: 'switchState',
              target: 'choice',
              state: 'resting',
              count: 2,
              restrictions: {
                type: 'character',
                targetField: 'self',
                zones: ['energyLine'],
                name: 'Hayato Suo',
                isResting: false,
                minSelection: 2,
                maxSelection: 2,
              },
            },
            {
              type: 'replacementEffect',
              effectType: 'battleLossStays',
              duration: 'attack',
              executeIfCount: { operator: '>=', value: 2 },
            },
          ],
        },
      ],
    }),
    { player: '1', zone: 'hand' },
  );
  const paymentIds = Array.from({ length: paymentCopies }, () =>
    driver.addCard(createTestCard({ name: 'Hayato Suo', restForDuration: 0 }), {
      player: '1',
      zone: 'energyLine',
    }),
  );
  const wrongName = driver.addCard(
    createTestCard({ name: 'Other character', restForDuration: 0 }),
    {
      player: '1',
      zone: 'energyLine',
    },
  );
  const attacker = driver.addCard(
    createTestCard({
      power: 9000,
      restForDuration: 0,
      abilities: [
        {
          id: 'ready-defender-for-follow-up-battle',
          timing: 'onAttackEnd',
          actions: [
            {
              type: 'switchState',
              target: 'opponentAll',
              state: 'active',
              restrictions: { zones: ['frontLine'], name: 'Hayato Suo' },
            },
          ],
        },
      ],
    }),
    { player: '0', zone: 'frontLine' },
  );
  const nextAttacker = driver.addCard(createTestCard({ power: 9000, restForDuration: 0 }), {
    player: '0',
    zone: 'frontLine',
  });
  await driver.raidCard(suo, base, 'frontLine');
  expect(driver.findCard(suo)?.isRaided).toBe(true);
  await driver.advanceTurn('1');
  await driver.attack(attacker, '0');
  await driver.targetLife(0, '1');
  await driver.declareBlock(suo, '1');
  return { driver, suo, paymentIds, wrongName, attacker, nextAttacker };
}

describe('WBK-1-061 paid battle-loss prevention', () => {
  it('keeps the paid blocker only for the current lost battle', async () => {
    const { driver, suo, paymentIds, wrongName, attacker, nextAttacker } = await enterSuoBlock(2);
    await driver.confirmOptional(true, '1');
    expect(driver.resolution?.validTargets).toEqual(expect.arrayContaining(paymentIds));
    expect(driver.resolution?.validTargets).not.toContain(wrongName);
    await driver.pickTargets(paymentIds, '1');

    for (const id of paymentIds) expect(driver.findCard(id)?.restForDuration).toBeGreaterThan(0);
    expect(driver.findCard(wrongName)?.restForDuration).toBe(0);
    expect(driver.resolution).toBeUndefined();
    expect(driver.G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'battleResolved',
        attackerId: attacker,
        blockerId: suo,
        result: 'win',
      }),
    );
    expect(driver.isInZone(suo, 'frontLine', '1')).toBe(true);

    await driver.attack(nextAttacker, '0');
    await driver.targetLife(0, '1');
    await driver.declareBlock(suo, '1');
    expect(driver.resolution).toBeUndefined();
    expect(driver.isInZone(suo, 'sidelined', '1')).toBe(true);
  });

  it('sidelines the loser without resting the payment cards when the player declines', async () => {
    const { driver, suo, paymentIds } = await enterSuoBlock(2);
    await driver.confirmOptional(false, '1');
    expect(driver.isInZone(suo, 'sidelined', '1')).toBe(true);
    for (const id of paymentIds) expect(driver.findCard(id)?.restForDuration).toBe(0);
  });

  it('uses ordinary battle loss when the defender has only one eligible payment card', async () => {
    const { driver, suo, paymentIds } = await enterSuoBlock(1);
    expect(driver.resolution).toBeUndefined();
    expect(driver.isInZone(suo, 'sidelined', '1')).toBe(true);
    expect(driver.findCard(paymentIds[0])?.restForDuration).toBe(0);
  });
});
