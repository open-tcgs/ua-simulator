import { describe, expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from './test';

describe('savedResultBpSum public flow', () => {
  it('caps the follow-up target from exactly two successful hand-to-removal moves', async () => {
    const driver = new GameTestDriver(undefined, {
      playerField: createTestField({ hand: [], deck: [], life: [] }),
      playerTwoField: createTestField({ hand: [], deck: [], life: [] }),
    });
    driver.setTurn('0').setLife('0', 5).setLife('1', 5).updateAvailableAp('0', 2);

    const first = driver.addCard(createTestCard({ power: 2000 }), {
      id: 'saved-bp-hand-a',
      zone: 'hand',
      player: '0',
    });
    const second = driver.addCard(createTestCard({ power: 3000 }), {
      id: 'saved-bp-hand-b',
      zone: 'hand',
      player: '0',
    });
    const below = driver.addCard(createTestCard({ power: 5000 }), {
      id: 'saved-bp-opponent-below',
      zone: 'frontLine',
      player: '1',
    });
    const above = driver.addCard(createTestCard({ power: 5001 }), {
      id: 'saved-bp-opponent-above',
      zone: 'frontLine',
      player: '1',
    });
    const source = driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'saved-bp-public',
            timing: 'activateMain',
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'removal',
                saveResultAs: 'saved-bp-public-result',
                minSelection: 2,
                maxSelection: 2,
                restrictions: { zones: ['hand'] },
              },
              {
                type: 'moveToZone',
                target: 'opponentChoice',
                destinationZone: 'sidelined',
                restrictions: {
                  zones: ['frontLine'],
                  dynamicBpMax: {
                    source: 'savedResultBpSum',
                    resultKey: 'saved-bp-public-result',
                  },
                },
              },
            ],
          },
        ],
      }),
      { id: 'saved-bp-source', zone: 'frontLine', player: '0' },
    );

    await driver.activateMainAbility(source, 'saved-bp-public');
    expect(driver.resolution?.validTargets).toEqual([first, second]);
    await driver.pickTarget(first);
    await driver.pickTarget(second);
    await driver.confirmAbilityTargets();

    expect(driver.resolution?.validTargets).toContain(below);
    expect(driver.resolution?.validTargets).not.toContain(above);
    await driver.pickTarget(below);
    await driver.confirmAbilityTargets();

    expect(driver.isInZone(first, 'removal', '0')).toBe(true);
    expect(driver.isInZone(second, 'removal', '0')).toBe(true);
    expect(driver.isInZone(below, 'sidelined', '1')).toBe(true);
    expect(driver.isInZone(above, 'frontLine', '1')).toBe(true);
  });
});
