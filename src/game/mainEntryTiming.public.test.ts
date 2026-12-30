import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from './test';

describe('main-entry timing through public moves', () => {
  it('dispatches the own main-entry response on the first accepted Main action', async () => {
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
    const siegId = driver.addCard(
      createTestCard({
        gameCardId: 'sieg-main-entry',
        abilities: [
          {
            id: 'sieg-main-entry-sideline',
            timing: 'onMainPhaseStart',
            actions: [{ type: 'sideline', target: 'self' }],
          },
        ],
      }),
      { id: 'sieg-main-entry', zone: 'frontLine', player: '0' },
    );
    driver.setLife('0', 1).setLife('1', 1).setTurn('1');

    expect((await driver.advanceTurn('1')).applied).toBe(true);
    expect(driver.isInZone(siegId, 'frontLine', '0')).toBe(true);
    await driver.playCard(enterMain, 'frontLine');
    expect(driver.isInZone(siegId, 'sidelined', '0')).toBe(true);
  });
});
