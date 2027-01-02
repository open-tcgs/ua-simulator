import { describe, expect, it } from 'vitest';
import type { Card } from '@core-types';
import { createTestCard, GameTestDriver } from './test';

type DynamicBpMax = Record<string, unknown>;

function setup() {
  const driver = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  return driver;
}

type Driver = ReturnType<typeof setup>;

/** Kagura-shaped When Played: sideline one opposing front-line character with BP <= 1000 x count. */
function addSource(driver: Driver, dynamicBpMax: DynamicBpMax) {
  return driver.addCard(
    createTestCard({
      name: 'Kagura',
      apCost: 0,
      requiredEnergy: 0,
      abilities: [
        {
          id: 'kagura-onplayed',
          timing: 'onPlayed',
          actions: [
            {
              type: 'sideline',
              target: 'opponentChoice',
              restrictions: {
                type: 'character',
                zones: ['frontLine'],
                minSelection: 0,
                maxSelection: 1,
                dynamicBpMax,
              },
            },
          ],
        },
      ],
    } as Partial<Card>),
    { id: 'source', zone: 'hand' },
  );
}

async function canSideline(dynamicBpMax: DynamicBpMax, field: string[], opponentBp: number) {
  const driver = setup();
  field.forEach((name, index) =>
    driver.addCard(createTestCard({ name }), { id: `ally-${index}`, zone: index % 2 ? 'energyLine' : 'frontLine' }),
  );
  const target = driver.addCard(createTestCard({ name: 'Opponent', power: opponentBp }), {
    id: 'opponent',
    zone: 'frontLine',
    player: '1',
  });
  const source = addSource(driver, dynamicBpMax);
  expect((await driver.playCard(source, 'frontLine')).applied).toBe(true);
  try {
    await driver.waitForActivePlayerStage('0', 'pickAbilityTarget');
  } catch {
    // With minSelection 0 and no legal target the ability resolves without a prompt.
    return false;
  }
  return driver.G.activeResolution?.validTargets?.includes(target) ?? false;
}

const names = ['Sakata Gintoki', 'Shimura Shinpachi', 'Sadaharu'];

describe('dynamicBpMax fieldCount distinct card names (GNT/1-086)', () => {
  const legacy: DynamicBpMax = {
    source: 'fieldCount',
    baseValue: 0,
    perCount: 1000,
    restrictions: { name: names },
  };
  const aggregate: DynamicBpMax = {
    source: 'fieldCount',
    targetField: 'self',
    baseValue: 0,
    perCount: 1000,
    restrictions: { name: names },
  };

  it('legacy fieldCount counts duplicate names once when distinctNames is set', async () => {
    // Two Gintoki + one Shinpachi: 2 distinct names => 2000. A 2500 BP target must not be valid.
    expect(await canSideline({ ...legacy, distinctNames: true }, ['Sakata Gintoki', 'Sakata Gintoki', 'Shimura Shinpachi'], 2500)).toBe(false);
    expect(await canSideline({ ...legacy, distinctNames: true }, ['Sakata Gintoki', 'Sakata Gintoki', 'Shimura Shinpachi'], 2000)).toBe(true);
  });

  it('aggregate fieldCount counts duplicate names once when distinctNames is set', async () => {
    expect(await canSideline({ ...aggregate, distinctNames: true }, ['Sakata Gintoki', 'Sakata Gintoki', 'Shimura Shinpachi'], 2500)).toBe(false);
    expect(await canSideline({ ...aggregate, distinctNames: true }, ['Sakata Gintoki', 'Shimura Shinpachi', 'Sadaharu'], 3000)).toBe(true);
  });

  it('keeps counting cards, not distinct names, when distinctNames is omitted', async () => {
    const legacyDouble = await canSideline(legacy, ['Sakata Gintoki', 'Sakata Gintoki', 'Shimura Shinpachi'], 2500);
    const aggregateDouble = await canSideline(aggregate, ['Sakata Gintoki', 'Sakata Gintoki', 'Shimura Shinpachi'], 2500);
    console.log('BASELINE legacy double-counts:', legacyDouble, 'aggregate double-counts:', aggregateDouble);
    // Without distinctNames, three matching cards count as three: the 2500 BP target stays legal.
    expect(legacyDouble).toBe(true);
    expect(aggregateDouble).toBe(true);
  });
});
