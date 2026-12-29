import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('scheduleDelayedAbility public path', () => {
  it('draws once at own main end after the source sidelines itself', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 5).setLife('1', 5).addEnergy('0', 1).setTurn('0');
    const sourceId = driver.addCard(
      createTestCard({
        gameCardId: 'public-scheduled-source',
        restForDuration: 0,
        abilities: [
          {
            id: 'public-scheduled-source-activate',
            timing: 'activateMain',
            cost: { resting: true },
            actions: [
              { type: 'sideline', target: 'self' },
              {
                type: 'scheduleDelayedAbility',
                triggerPlayer: 'self',
                duration: 'turn',
                delayedAbility: {
                  id: 'public-scheduled-draw',
                  timing: 'onMainPhaseEnd',
                  actions: [{ type: 'draw', count: 1 }],
                },
              },
            ],
          },
        ],
      }),
      { id: 'public-scheduled-source', zone: 'frontLine', player: '0' },
    );
    driver.updateResources('0');
    const handBefore = driver.field('0').hand.length;

    expect((await driver.activateMainAbility(sourceId)).applied).toBe(true);
    expect(driver.isInZone(sourceId, 'sidelined', '0')).toBe(true);
    expect((await driver.endTurn('0')).applied).toBe(true);
    expect(driver.field('0').hand).toHaveLength(handBefore + 1);

    expect((await driver.endCombat('0')).applied).toBe(true);
    expect((await driver.endTurn('0')).applied).toBe(true);
    expect((await driver.endTurn('1')).applied).toBe(true);
    expect(driver.field('0').hand).toHaveLength(handBefore + 1);
    await driver.advanceTurn('1');
    await driver.waitForActivePlayerStage('0', 'main');
    const nextHand = driver.field('0').hand.length;
    expect((await driver.endTurn('0')).applied).toBe(true);
    expect(driver.field('0').hand).toHaveLength(nextHand);
  });
});
