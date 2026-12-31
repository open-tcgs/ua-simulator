import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';

describe('selected hand plays into empty field slots', () => {
  it('commits both arrivals only after the final line choice and then offers When Played', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 2).setLife('1', 2);
    for (let index = 0; index < 3; index++) {
      driver.addCard(createTestCard(), { id: `energy-${index}`, zone: 'energyLine' });
    }
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'play-two',
            timing: 'activateMain',
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                zones: ['hand'],
                playState: 'resting',
                emptySlotsOnly: true,
                restrictions: {
                  targetField: 'self',
                  type: 'character',
                  minSelection: 2,
                  maxSelection: 2,
                },
              },
            ],
          },
        ],
      }),
      { id: 'source', zone: 'frontLine' },
    );
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'ready-entrant',
            timing: 'onPlayed',
            actions: [
              {
                type: 'switchState',
                target: 'choice',
                state: 'active',
                restrictions: { targetField: 'self', zones: ['frontLine'], minSelection: 1 },
              },
            ],
          },
        ],
      }),
      { id: 'first', zone: 'hand' },
    );
    driver.addCard(createTestCard(), { id: 'second', zone: 'hand' });

    await driver.activateMainAbility('source', 'play-two');
    await driver.pickTargets(['first', 'second']);
    const firstDecision = driver.G.pendingPlayCard?.resolutionDecision;
    expect(firstDecision).toBeDefined();
    await driver.pickPlacement('energyLine', firstDecision);

    expect(driver.isInZone('first', 'hand', '0')).toBe(true);
    expect(driver.isInZone('second', 'hand', '0')).toBe(true);
    expect(driver.G.pendingPlayCard?.validDestinations).toEqual(['frontLine']);
    expect(driver.G.turnHistory.events.filter((event) => event.type === 'playedCard')).toEqual([]);
    await expect(driver.pickPlacement('energyLine')).rejects.toThrow();

    await expect(driver.pickPlacement('frontLine', firstDecision)).rejects.toThrow();
    await driver.pickPlacement('frontLine');
    expect(driver.isInZone('first', 'energyLine', '0')).toBe(true);
    expect(driver.isInZone('second', 'frontLine', '0')).toBe(true);
    expect(driver.findCard('second')?.restForDuration).toBe(1);
    await driver.waitForStage('0', 'pickAbilityTarget');
    expect(driver.resolution?.validTargets).toContain('second');
    await driver.pickTargets(['second']);
    expect(driver.findCard('second')?.restForDuration).toBe(0);
  });
});
