import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '.';

function createQueuedSelfPlayDriver() {
  const driver = new GameTestDriver();
  driver.setTurn('0').setLife('0', 5).setLife('1', 5);
  driver.updateAvailableAp('0', 1);

  const allyId = driver.addCard(
    createTestCard({
      gameCardId: 'queued-self-play-ally',
      name: 'Resting Ally',
      type: 'character',
      restForDuration: 1,
    }),
    { id: 'queued-self-play-ally', zone: 'frontLine', player: '0' },
  );
  const sourceId = driver.addCard(
    createTestCard({
      gameCardId: 'queued-self-play-source',
      name: 'Queued Self Play',
      type: 'character',
      abilities: [
        {
          id: 'queued-self-play-activate',
          timing: 'activateMain',
          cost: { ap: 1 },
          conditions: [{ type: 'zoneCheck', value: 'hand' }],
          actions: [
            {
              type: 'playCard',
              target: 'self',
              zones: ['hand'],
              playState: 'resting',
            },
            {
              type: 'switchState',
              target: 'choice',
              state: 'active',
              count: 1,
              restrictions: {
                zones: ['frontLine'],
                targetField: 'self',
                type: 'character',
                excludeSource: true,
                minSelection: 1,
                maxSelection: 1,
              },
              executeIfCount: { operator: '>=', value: 1 },
            },
          ],
        },
      ],
    }),
    { id: 'queued-self-play-source', zone: 'hand', player: '0' },
  );

  return { driver, sourceId, allyId };
}

describe('queued non-interactive self-play continuation', () => {
  it('retains the following action until placement is chosen', async () => {
    const { driver, sourceId, allyId } = createQueuedSelfPlayDriver();

    expect((await driver.activateMainAbility(sourceId)).applied).toBe(true);
    expect(driver.stage).toBe('resolveAbilities');
    expect(driver.isInZone(sourceId, 'hand', '0')).toBe(true);

    expect((await driver.pickPlacement('frontLine')).applied).toBe(true);
    expect(driver.stage).toBe('pickAbilityTarget');
    expect(driver.isInZone(sourceId, 'frontLine', '0')).toBe(true);
    expect(driver.findCard(sourceId)?.restForDuration).toBe(1);

    expect((await driver.pickTargets([allyId])).applied).toBe(true);
    expect(driver.findCard(allyId)?.restForDuration).toBe(0);
  });

  it('finishes the ability after placement cancellation without running the next action', async () => {
    const { driver, sourceId, allyId } = createQueuedSelfPlayDriver();

    expect((await driver.activateMainAbility(sourceId)).applied).toBe(true);
    expect((await driver.cancelPlacement()).applied).toBe(true);

    expect(driver.stage).toBe('main');
    expect(driver.isInZone(sourceId, 'hand', '0')).toBe(true);
    expect(driver.findCard(allyId)?.restForDuration).toBe(1);
  });
});
