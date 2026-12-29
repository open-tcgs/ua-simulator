import { describe, expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';

describe('reveal movement contracts', () => {
  it.each([false, true])(
    'resumes a two-card reveal across field replacements (cancel first = %s)',
    async (cancelFirst) => {
      const driver = new GameTestDriver();
      driver.setLife('0', 5).setLife('1', 5);
      driver.addCard(
        createTestCard({
          abilities: [
            {
              id: 'reveal-two',
              timing: 'activateMain',
              actions: [
                { type: 'reveal', count: 2, sourceZone: 'deck', destinationZone: 'energyLine' },
                { type: 'draw', count: 1, executeIfCount: { operator: '==', value: 2 } },
              ],
            },
          ],
        }),
        { id: 'source', zone: 'frontLine' },
      );
      for (let i = 0; i < 4; i++)
        driver.addCard(createTestCard(), { id: `energy-${i}`, zone: 'energyLine' });
      driver.addCard(createTestCard(), { id: 'follow-up', zone: 'deck' });
      driver.addCard(createTestCard(), { id: 'second', zone: 'deck' });
      driver.addCard(createTestCard(), { id: 'first', zone: 'deck' });

      await driver.activateMainAbility('source', 'reveal-two');
      expect(driver.stage).toBe('pickFieldReplacement');
      expect(driver.G.pendingPlayCard?.fieldPlacementContinuation).toMatchObject({
        remainingTargetIds: ['second'],
        resultCount: 2,
      });
      const batch = driver.G.pendingPlayCard?.zoneChangeCause?.movementBatchId;
      expect(batch).toEqual(expect.any(String));
      if (cancelFirst) {
        await driver.cancelFieldReplacement();
        await driver.cancelPlacement();
      } else await driver.pickFieldReplacement('energy-0');
      expect(driver.stage).toBe('pickFieldReplacement');
      expect(driver.G.pendingPlayCard?.cardId).toBe('second');
      expect(driver.G.pendingPlayCard?.zoneChangeCause?.movementBatchId).toBe(batch);
      expect(driver.isInZone('follow-up', 'deck', '0')).toBe(true);
      await driver.pickFieldReplacement('energy-1');
      expect(driver.isInZone('second', 'energyLine', '0')).toBe(true);
      expect(driver.isInZone(cancelFirst ? 'first' : 'follow-up', 'hand', '0')).toBe(true);
      expect(driver.G.pendingPlayCard).toBeUndefined();
      expect(
        driver.G.turnHistory.events.filter(
          (e) => e.type === 'reveal' && ['first', 'second'].includes(e.cardId),
        ),
      ).toHaveLength(2);
    },
  );

  it('groups a hand reveal into one trigger batch whose responder can select either sidelined card', async () => {
    const driver = new GameTestDriver();
    driver.setLife('0', 5).setLife('1', 5);
    driver.addCard(
      createTestCard({
        abilities: [
          {
            id: 'reveal-hand',
            timing: 'activateMain',
            actions: [
              { type: 'reveal', count: 2, sourceZone: 'hand', destinationZone: 'sidelined' },
            ],
          },
          {
            id: 'batch-response',
            timing: 'onSidelined',
            oncePerTurn: true,
            conditions: [
              { type: 'isNotSource' },
              { type: 'zoneCheck', checkProperty: 'previousZone', value: 'hand' },
            ],
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'hand',
                restrictions: {
                  zones: ['sidelined'],
                  targetField: 'self',
                  cardId: 'sidelinedByTriggerBatch',
                  minSelection: 1,
                  maxSelection: 1,
                },
              },
              { type: 'draw', count: 1 },
            ],
          },
        ],
      }),
      { id: 'source', zone: 'frontLine' },
    );
    driver.addCard(createTestCard(), { id: 'first', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'second', zone: 'hand' });
    driver.addCard(createTestCard(), { id: 'draw', zone: 'deck' });
    await driver.activateMainAbility('source', 'reveal-hand');
    await driver.waitForStage('0', 'pickAbilityTarget');
    expect(driver.resolution?.validTargets).toEqual(expect.arrayContaining(['first', 'second']));
    const moves = driver.G.turnHistory.events.filter(
      (e) => e.type === 'movedToZone' && e.to === 'sidelined',
    );
    expect(moves).toHaveLength(2);
    const batches = moves.map((e) =>
      e.type === 'movedToZone' ? e.zoneChangeCause?.movementBatchId : undefined,
    );
    expect(batches[0]).toEqual(expect.any(String));
    expect(batches[1]).toBe(batches[0]);
    await driver.pickTarget('second');
    await driver.confirmAbilityTargets();
    expect(driver.isInZone('second', 'hand', '0')).toBe(true);
    expect(driver.isInZone('draw', 'hand', '0')).toBe(true);
    expect(driver.stage).toBe('main');
  });
});
