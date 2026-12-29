import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';

function setupChosenBaseRaid() {
  const driver = new GameTestDriver(undefined, {
    stage: 'main',
    turn: 3,
    playerField: createTestField({ hand: [], deck: [] }),
    playerTwoField: createTestField({ hand: [], deck: [] }),
  });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  const base = driver.addCard(createTestCard({ name: 'DEN-O Base' }), {
    id: 'independent-base',
    zone: 'frontLine',
  });
  const top = driver.addCard(
    createTestCard({
      name: 'DEN-O Upgrade',
      power: 4000,
      raidTargets: ['DEN-O Base'],
      keywords: { raid: { name: 'raid', value: 1 } },
    }),
    { id: 'bonus-top', zone: 'hand' },
  );
  const source = driver.addCard(
    createTestCard({
      name: 'Unrelated Initiator',
      abilities: [
        {
          id: 'independent-base-raid',
          timing: 'activateMain',
          actions: [
            {
              type: 'playCard',
              target: 'choice',
              raid: true,
              minSelection: 0,
              maxSelection: 1,
              restrictions: { zones: ['hand'], name: 'DEN-O Upgrade' },
              raidOptions: { baseTarget: 'choice', bpBonus: 1000 },
            },
          ],
        },
      ],
    }),
    { id: 'raid-initiator', zone: 'frontLine' },
  );
  return { driver, base, top, source };
}

describe('chosen-base effect Raid success bonus', () => {
  it('buffs the successfully Raided top on another host, not the initiating source', async () => {
    const { driver, base, top, source } = setupChosenBaseRaid();
    await driver.activateMainAbility(source, 'independent-base-raid');
    await driver.pickTarget(top);
    await driver.confirmAbilityTargets();
    await driver.raidTarget(base);
    expect(driver.findCard(top)?.raidedCard).toBe(base);
    expect(driver.getPower(top)).toBe(5000);
    expect(driver.getPower(source)).toBe(1000);
  });

  it('awards no bonus when the optional Raid play is declined', async () => {
    const { driver, base, top, source } = setupChosenBaseRaid();
    await driver.activateMainAbility(source, 'independent-base-raid');
    await driver.confirmAbilityTargets();
    expect(driver.isInZone(top, 'hand', '0')).toBe(true);
    expect(driver.isInZone(base, 'frontLine', '0')).toBe(true);
    expect(driver.getPower(top)).toBe(4000);
    expect(driver.getPower(source)).toBe(1000);
  });
});
