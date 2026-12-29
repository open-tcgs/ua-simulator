import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../../test';
import { CardAbilitySchema } from '../../../types/actions/schemas';

const frontLineOpponent = {
  targetField: 'opponent',
  zones: ['frontLine'],
  type: 'character',
  minSelection: 0,
  maxSelection: 1,
};

function setup(relativeRestriction: Record<string, unknown>) {
  const driver = new GameTestDriver();
  const grant = CardAbilitySchema.parse({
    id: 'grant-relative-bp-attack',
    timing: 'activateMain',
    actions: [
      {
        type: 'gainAbility',
        target: 'all',
        duration: 'turn',
        restrictions: { name: 'Attacker', zones: ['frontLine'], targetField: 'self' },
        grantedAbility: {
          id: 'relative-bp-attack',
          timing: 'onAttack',
          actions: [
            {
              type: 'switchState',
              target: 'choice',
              state: 'resting',
              restrictions: { ...frontLineOpponent, ...relativeRestriction },
            },
          ],
        },
      },
    ],
  });
  const boost = CardAbilitySchema.parse({
    id: 'boost-source-and-targets',
    timing: 'activateMain',
    actions: [
      {
        type: 'modifyBP',
        target: 'all',
        amount: 500,
        duration: 'turn',
        restrictions: { name: 'Attacker', zones: ['frontLine'], targetField: 'self' },
      },
      {
        type: 'modifyBP',
        target: 'all',
        amount: 500,
        duration: 'turn',
        restrictions: { name: 'Higher', zones: ['frontLine'], targetField: 'opponent' },
      },
      {
        type: 'modifyBP',
        target: 'all',
        amount: 1000,
        duration: 'turn',
        restrictions: { name: 'Changes to Equal', zones: ['frontLine'], targetField: 'opponent' },
      },
    ],
  });
  driver.setLife('0', 5).setLife('1', 5);
  driver.addCard(
    createTestCard({ name: 'Grant Provider', type: 'site', power: 0, abilities: [grant, boost] }),
    { id: 'provider', zone: 'energyLine' },
  );
  driver.addCard(createTestCard({ name: 'Attacker', power: 4000, restForDuration: 0 }), {
    id: 'attacker',
    zone: 'frontLine',
  });
  for (const [id, name, power, zone] of [
    ['lower', 'Lower', 3500, 'frontLine'],
    ['equal', 'Equal', 4000, 'frontLine'],
    ['higher', 'Higher', 4500, 'frontLine'],
    ['changes', 'Changes to Equal', 3500, 'frontLine'],
    ['wrong-zone', 'Energy Decoy', 4000, 'energyLine'],
  ] as const) {
    driver.addCard(createTestCard({ name, power, restForDuration: 0 }), { id, player: '1', zone });
  }
  return driver;
}

async function grantAndAttack(driver: GameTestDriver, changeBp: boolean) {
  await driver.activateMainAbility('provider', 'grant-relative-bp-attack');
  if (changeBp) {
    await driver.activateMainAbility('provider', 'boost-source-and-targets');
    expect(driver.getPower('provider')).toBe(0);
    expect(driver.getPower('attacker')).toBe(4500);
    expect(driver.getPower('equal')).toBe(4000);
    expect(driver.getPower('higher')).toBe(5000);
    expect(driver.getPower('changes')).toBe(4500);
  }
  await driver.attack('attacker');
  expect(driver.stage).toBe('pickAbilityTarget');
}

describe('current BP matching through a granted attack ability', () => {
  it.each([
    { changeBp: false, chosen: 'equal' },
    { changeBp: true, chosen: 'changes' },
  ])('offers only $chosen when BP changes are $changeBp', async ({ changeBp, chosen }) => {
    const driver = setup({ matchesSourceCardProperties: ['currentBp'] });
    await grantAndAttack(driver, changeBp);
    expect(driver.resolution?.validTargets).toEqual([chosen]);
    await driver.pickTargets([chosen]);

    expect(driver.findCard(chosen)?.restForDuration).toBeGreaterThan(0);
    for (const id of ['lower', 'equal', 'higher', 'changes', 'wrong-zone']) {
      if (id !== chosen) expect(driver.findCard(id)?.restForDuration).toBe(0);
    }
  });

  it('keeps the dynamic source cap available for targets below or equal to the current BP', async () => {
    const driver = setup({ dynamicBpMax: { source: 'sourceCurrentBp' } });
    await grantAndAttack(driver, true);
    expect(driver.resolution?.validTargets).toEqual(
      expect.arrayContaining(['lower', 'equal', 'changes']),
    );
    expect(driver.resolution?.validTargets).toHaveLength(3);
    await driver.pickTargets(['lower']);
    expect(driver.findCard('lower')?.restForDuration).toBeGreaterThan(0);
  });
});
