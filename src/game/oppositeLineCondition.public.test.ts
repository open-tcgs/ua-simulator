import { createTestCard, GameTestDriver } from './test';
import { describe, expect, it } from 'vitest';

type FieldLine = 'frontLine' | 'energyLine';

function setup(sourceLine: FieldLine) {
  const driver = new GameTestDriver().setLife('0', 5).setLife('1', 5);
  const source = driver.addCard(
    createTestCard({
      name: 'Animalia',
      abilities: [
        {
          id: 'move-toward-vorpal-bunny',
          timing: 'activateMain',
          oncePerTurn: true,
          conditions: [
            {
              type: 'cardExists',
              restrictions: {
                targetField: 'self',
                zones: ['frontLine', 'energyLine'],
                affinity: 'Vorpal Bunny',
                sameLine: false,
              },
            },
          ],
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'otherLine' }],
        },
      ],
    }),
    { zone: sourceLine },
  );
  return { driver, source };
}

describe('opposite-line card condition through public moves', () => {
  it.each([
    ['frontLine', 'energyLine'],
    ['energyLine', 'frontLine'],
  ] as const)('moves the source from %s to %s when its ally is there', async (from, to) => {
    const { driver, source } = setup(from);
    const bunny = createTestCard({ affinities: 'Vorpal Bunny' });
    driver.addCard(bunny, { id: 'opposite-line-bunny', zone: to });
    driver.addCard(bunny, { id: 'same-line-bunny', zone: from });

    expect((await driver.activateMainAbility(source)).applied).toBe(true);
    expect(driver.isInZone(source, to, '0')).toBe(true);
    await expect(driver.activateMainAbility(source)).rejects.toThrow(/illegal/);
    expect(driver.isInZone(source, to, '0')).toBe(true);
  });

  it.each([
    { location: 'the same line', zone: 'frontLine', player: '0' },
    { location: 'off the field', zone: 'sidelined', player: '0' },
    { location: 'the opposing field', zone: 'energyLine', player: '1' },
  ] as const)(
    'rejects activation when the only match is on $location',
    async ({ zone, player }) => {
      const { driver, source } = setup('frontLine');
      driver.addCard(createTestCard({ affinities: 'Vorpal Bunny' }), {
        id: 'ineligible-bunny',
        zone,
        player,
      });

      await expect(driver.activateMainAbility(source)).rejects.toThrow(/illegal/);
      expect(driver.isInZone(source, 'frontLine', '0')).toBe(true);
    },
  );
});
