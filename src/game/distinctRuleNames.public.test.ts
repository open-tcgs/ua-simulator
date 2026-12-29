import { describe, expect, it } from 'vitest';
import type { CardCondition } from '../types/rules/conditions/schema';
import { createTestCard, GameTestDriver } from './test';

const squad = 'The 7th Squad';
const effectiveNames: CardCondition = {
  type: 'cardExists',
  targetField: 'self',
  operator: '>=',
  count: 4,
  distinctBy: { property: 'effectiveName' },
  restrictions: { affinity: squad },
};

function setup() {
  const driver = new GameTestDriver(undefined, { stage: 'main', turn: 3 });
  driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 3);
  driver.addCard(createTestCard({ name: 'Proof Draw' }), { id: 'proof-draw', zone: 'deck' });
  return driver;
}

type Driver = ReturnType<typeof setup>;

function addSquadMember(driver: Driver, name: string, zone = 'frontLine', player: '0' | '1' = '0') {
  return driver.addCard(createTestCard({ name, affinities: squad }), { zone, player });
}

function addDualNameSource(driver: Driver, condition: CardCondition) {
  return driver.addCard(
    createTestCard({
      name: 'Himari & Shushu',
      aliases: ['Himari and Shushu'],
      treatedAsNames: ['Himari Azuma', 'Shushu Suruga'],
      affinities: squad,
      requiredEnergy: 0,
      apCost: 1,
      abilities: [
        {
          id: 'count-squad-names',
          timing: 'onPlayed',
          conditions: [condition],
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    }),
    { id: 'dual-name', zone: 'hand' },
  );
}

describe('distinct effective card names through public plays', () => {
  it('counts both rule names on one character and a qualifying Site across the field', async () => {
    const driver = setup();
    addSquadMember(driver, 'Kyouka Uzen');
    driver.addCard(
      createTestCard({ name: 'The 7th Squad Dorms', type: 'site', affinities: squad }),
      {
        zone: 'energyLine',
      },
    );
    const source = addDualNameSource(driver, effectiveNames);

    expect((await driver.playCard(source, 'energyLine')).applied).toBe(true);
    expect(driver.isInZone('proof-draw', 'hand', '0')).toBe(true);
  });

  it('deduplicates overlapping names and excludes aliases, other affinities and the opponent', async () => {
    const driver = setup();
    driver.addCard(
      createTestCard({ name: 'Himari Azuma', affinities: squad, aliases: ['Himari', 'H. Azuma'] }),
      { zone: 'frontLine' },
    );
    addSquadMember(driver, 'Kyouka Uzen', 'energyLine');
    addSquadMember(driver, 'Nei Ookawamura', 'frontLine', '1');
    driver.addCard(createTestCard({ name: 'Tenka Izumo', affinities: 'The 6th Squad' }), {
      zone: 'frontLine',
    });
    const source = addDualNameSource(driver, effectiveNames);

    expect((await driver.playCard(source, 'energyLine')).applied).toBe(true);
    expect(driver.isInZone('proof-draw', 'deck', '0')).toBe(true);
  });

  it('keeps the existing uniqueProperty name comparison grouped by one value per card', async () => {
    const driver = setup();
    addSquadMember(driver, 'Kyouka Uzen');
    addSquadMember(driver, 'Nei Ookawamura', 'energyLine');
    const source = addDualNameSource(driver, {
      type: 'cardExists',
      operator: '>=',
      count: 4,
      restrictions: { affinity: squad, uniqueProperty: 'name' },
    });

    expect((await driver.playCard(source, 'energyLine')).applied).toBe(true);
    expect(driver.isInZone('proof-draw', 'deck', '0')).toBe(true);
  });

  it('counts an active replacement instead of its printed name and any lookup aliases', async () => {
    for (const otherName of ['Kyouka Uzen', 'Nei Ookawamura']) {
      const driver = setup();
      addSquadMember(driver, otherName);
      driver.addCard(
        createTestCard({
          name: 'Kyouka Uzen',
          affinities: squad,
          aliases: ['Lookup Kyouka'],
          abilities: [
            {
              id: 'conditional-name',
              timing: 'continuous',
              conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
              nameReplacement: { name: 'Nei Ookawamura' },
              actions: [],
            },
          ],
        }),
        { zone: 'energyLine' },
      );
      const source = addDualNameSource(driver, effectiveNames);

      expect((await driver.playCard(source, 'energyLine')).applied).toBe(true);
      expect(driver.isInZone('proof-draw', 'hand', '0')).toBe(otherName === 'Kyouka Uzen');
    }
  });

  it.each([
    ['Himari Azuma', true],
    ['Shushu Suruga', true],
    ['Himari & Shushu', false],
    ['Himari and Shushu', false],
  ] as const)(
    'matches the gameplay name %s only when the rules grant it',
    async (name, matches) => {
      const driver = setup();
      const source = addDualNameSource(driver, {
        type: 'cardExists',
        restrictions: { name },
      });

      expect((await driver.playCard(source, 'energyLine')).applied).toBe(true);
      expect(driver.isInZone('proof-draw', matches ? 'hand' : 'deck', '0')).toBe(true);
    },
  );
});
