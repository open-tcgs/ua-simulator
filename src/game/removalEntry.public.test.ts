import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('removal-entry public path', () => {
  it('triggers the exact hand card after an own ability moves it to removal', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 5).setLife('1', 5).addEnergy('0', 1).setTurn('0');
    const removedId = driver.addCard(
      createTestCard({
        gameCardId: 'public-removal-target',
        abilities: [
          {
            id: 'public-removal-target-response',
            timing: 'onRemoved',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      }),
      { id: 'public-removal-target', zone: 'hand', player: '0' },
    );
    const sourceId = driver.addCard(
      createTestCard({
        gameCardId: 'public-removal-source',
        restForDuration: 0,
        abilities: [
          {
            id: 'public-removal-source-activate',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'removal',
                minSelection: 1,
                maxSelection: 1,
                restrictions: { zones: ['hand'] },
              },
            ],
          },
        ],
      }),
      { id: 'public-removal-source', zone: 'frontLine', player: '0' },
    );
    driver.updateResources('0');
    const handBefore = driver.field('0').hand.length;

    expect((await driver.activateMainAbility(sourceId)).applied).toBe(true);
    await expect(driver.waitForActivePlayerStage('0', 'pickAbilityTarget')).resolves.toBeDefined();
    expect((await driver.pickTarget(removedId)).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);

    expect(driver.isInZone(removedId, 'removal', '0')).toBe(true);
    expect(driver.field('0').hand).toHaveLength(handBefore);
  });
});
