import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('main phase start public path', () => {
  it('waits for an interactive turn-start play before dispatching the new card', async () => {
    const driver = new GameTestDriver();
    const enterMain = driver.addCard(
      createTestCard({
        gameCardId: 'enter-main',
        apCost: 0,
        requiredEnergy: 0,
        type: 'event',
        abilities: [],
      }),
      { zone: 'hand' },
    );
    driver.setLife('0', 5).setLife('1', 5).addEnergy('0', 1).setTurn('1');
    const createdId = driver.addCard(
      createTestCard({
        gameCardId: 'created-at-turn-start',
        requiredEnergy: 0,
        abilities: [
          {
            id: 'created-at-turn-start-main-entry',
            timing: 'onMainPhaseStart',
            actions: [{ type: 'sideline', target: 'self' }],
          },
        ],
      }),
      { id: 'created-at-turn-start', zone: 'hand', player: '0' },
    );
    driver.addCard(
      createTestCard({
        gameCardId: 'turn-start-source',
        abilities: [
          {
            id: 'turn-start-source-play',
            timing: 'onTurnStart',
            conditions: [{ type: 'duringYourTurn' }],
            actions: [
              {
                type: 'playCard',
                target: 'choice',
                minSelection: 1,
                maxSelection: 1,
                playState: 'active',
                destinationZone: 'frontLine',
                zones: ['hand'],
                restrictions: { type: 'character', energyMax: 0 },
              },
            ],
          },
        ],
      }),
      { id: 'turn-start-source', zone: 'frontLine', player: '0' },
    );
    driver.setTurn('1');

    expect((await driver.advanceTurn('1')).applied).toBe(true);
    await expect(driver.waitForActivePlayerStage('0', 'pickAbilityTarget')).resolves.toBeDefined();
    expect((await driver.pickTarget(createdId)).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);

    expect(driver.isInZone(createdId, 'frontLine', '0')).toBe(true);
    await driver.playCard(enterMain, 'frontLine');
    expect(driver.isInZone(createdId, 'sidelined', '0')).toBe(true);
    expect(driver.stage).toBe('main');
  });
});
