import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

async function enterMikariAttack(smallBlocker: boolean, activate = true) {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  const mikari = driver.addCard(
    createTestCard({
      name: 'Mikari Tachibana',
      power: 3500,
      restForDuration: 0,
      abilities: [
        {
          id: 'ngr-016-boost-and-force-block',
          timing: 'activateMain',
          oncePerTurn: true,
          cost: { placeFromHandToSideline: true },
          actions: [
            { type: 'modifyBP', target: 'self', amount: 500, duration: 'turn' },
            {
              type: 'gainAbility',
              target: 'self',
              duration: 'turn',
              grantedAbility: {
                id: 'ngr-016-bp-capped-block',
                timing: 'continuous',
                blockingRequirement: { bp: 'atMost', value: 3000 },
                actions: [],
              },
            },
          ],
        },
      ],
    }),
    { player: '0', zone: 'frontLine' },
  );
  const payment = driver.addCard(createTestCard(), { player: '0', zone: 'hand' });
  const large = driver.addCard(createTestCard({ power: 5000, restForDuration: 0 }), {
    player: '1',
    zone: 'frontLine',
  });
  if (smallBlocker) {
    driver.addCard(createTestCard({ power: 3000, restForDuration: 0 }), {
      id: 'blocker-at-cap',
      player: '1',
      zone: 'frontLine',
    });
  }
  if (activate) {
    await driver.activateMainAbility(mikari);
    await driver.pickTargets([payment], '0');
    expect(driver.isInZone(payment, 'sidelined', '0')).toBe(true);
    expect(driver.getPower(mikari)).toBe(4000);
  }
  await driver.attack(mikari);
  await driver.targetLife(0, '1');
  return { driver, large };
}

describe('NGR-1-016 BP-capped mandatory block', () => {
  it('rejects skipping when a legal blocker is at the 3000 BP ceiling', async () => {
    const { driver } = await enterMikariAttack(true);
    await expect(driver.skipBlock('1')).rejects.toThrow('skipBlock() was illegal');
  });

  it('rejects a larger blocker when the defender can block at 3000 BP', async () => {
    const { driver, large } = await enterMikariAttack(true);
    await expect(driver.declareBlock(large, '1')).rejects.toThrow('was illegal');
  });

  it('accepts the legal blocker at the 3000 BP ceiling', async () => {
    const { driver } = await enterMikariAttack(true);
    await driver.declareBlock('blocker-at-cap', '1');
    expect(driver.isInZone('blocker-at-cap', 'sidelined', '1')).toBe(true);
  });

  it('allows skipping when no eligible blocker meets the ceiling', async () => {
    const { driver } = await enterMikariAttack(false);
    await expect(driver.skipBlock('1')).resolves.toMatchObject({ applied: true });
  });

  it('allows voluntarily blocking above the ceiling when there is no qualifying blocker', async () => {
    const { driver, large } = await enterMikariAttack(false);
    await expect(driver.declareBlock(large, '1')).resolves.toMatchObject({ applied: true });
  });

  it('allows the defender to skip without activating the requirement', async () => {
    const { driver } = await enterMikariAttack(true, false);
    await expect(driver.skipBlock('1')).resolves.toMatchObject({ applied: true });
  });
});
