import { describe, expect, it } from 'vitest';
import type { CardAbility } from '@core-types';
import { createTestCard, GameTestDriver } from '../../../test';

function setupMovement(targetCount: number, occupied: number, expectedCount: number) {
  const driver = new GameTestDriver();
  driver.setLife('0', 5).setLife('1', 5);
  const ids = Array.from({ length: targetCount }, (_, i) => `moving-${i}`);
  const ability: CardAbility = {
    id: 'cancel-movement',
    timing: 'activateMain',
    actions: [
      {
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'energyLine',
        restrictions: {
          zones: ['sidelined'],
          targetField: 'self',
          cardId: ids,
          minSelection: targetCount,
          maxSelection: targetCount,
        },
      },
      // An overcount must draw a different number even if it skips the expected draw.
      { type: 'draw', count: 2, executeIfCount: { operator: '==', value: expectedCount + 1 } },
      { type: 'draw', count: 1, executeIfCount: { operator: '==', value: expectedCount } },
      { type: 'draw', count: 1 },
    ],
  };
  driver.addCard(createTestCard({ abilities: [ability] }), { id: 'source', zone: 'frontLine' });
  for (const id of ids) driver.addCard(createTestCard(), { id, zone: 'sidelined' });
  for (let i = 0; i < occupied; i++)
    driver.addCard(createTestCard(), { id: `energy-${i}`, zone: 'energyLine' });
  for (let i = 0; i < 4; i++) driver.addCard(createTestCard(), { id: `draw-${i}`, zone: 'deck' });
  return { driver, ability, ids };
}

describe('public movement placement cancellation', () => {
  it('backs out of replacement, then cancels the placement once and runs zero-count effects', async () => {
    const { driver, ability, ids } = setupMovement(1, 4, 0);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);
    expect(driver.stage).toBe('pickFieldReplacement');
    await driver.cancelFieldReplacement();
    expect(driver.stage).toBe('resolveAbilities');
    expect(driver.G.pendingPlayCard?.cardId).toBe(ids[0]);
    const hand = driver.field('0').hand.length;
    await driver.cancelPlacement();
    expect(driver.stage).toBe('main');
    expect(driver.G.pendingPlayCard).toBeUndefined();
    expect(driver.resolution).toBeFalsy();
    expect(driver.field('0').hand).toHaveLength(hand + 2);
    expect(driver.field('0').sidelined.map((c) => c.gameCardId)).toContain(ids[0]);
    expect(driver.field('0').energyLine).toHaveLength(4);
    expect(driver.field('0').removal).toHaveLength(0);
    expect(
      driver.G.turnHistory.events.filter((e) => e.type === 'movedToZone' && e.cardId === ids[0]),
    ).toHaveLength(0);
  });

  it('preserves prior moves and resumes remaining targets without counting the cancelled card', async () => {
    const { driver, ability, ids } = setupMovement(3, 3, 2);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);
    expect(driver.G.pendingPlayCard?.cardId).toBe(ids[1]);
    expect(driver.G.pendingPlayCard?.fieldPlacementContinuation?.runningCount).toBe(1);
    await driver.cancelFieldReplacement();
    const hand = driver.field('0').hand.length;
    await driver.cancelPlacement();
    expect(driver.stage).toBe('pickFieldReplacement');
    expect(driver.G.pendingPlayCard?.cardId).toBe(ids[2]);
    expect(driver.G.pendingPlayCard?.fieldPlacementContinuation?.runningCount).toBe(1);
    expect(driver.field('0').hand).toHaveLength(hand);
    await driver.pickFieldReplacement('energy-0');
    expect(driver.stage).toBe('main');
    expect(driver.G.pendingPlayCard).toBeUndefined();
    expect(driver.field('0').hand).toHaveLength(hand + 2);
    expect(driver.field('0').frontLine.map((c) => c.gameCardId)).toEqual(['source']);
    expect(driver.field('0').sidelined.map((c) => c.gameCardId)).toEqual([ids[1]]);
    expect(driver.field('0').energyLine.map((c) => c.gameCardId)).toEqual([
      'energy-1',
      'energy-2',
      ids[0],
      ids[2],
    ]);
    const moves = driver.G.turnHistory.events.filter(
      (e) => e.type === 'movedToZone' && ids.includes(e.cardId),
    );
    expect(moves).toEqual([
      expect.objectContaining({ type: 'movedToZone', cardId: ids[0] }),
      expect.objectContaining({ type: 'movedToZone', cardId: ids[2] }),
    ]);
  });

  it('can still choose a placement and replace successfully after backing out', async () => {
    const { driver, ability, ids } = setupMovement(1, 4, 1);
    await driver.activateMainAbility('source', ability.id);
    await driver.pickTargets(ids);
    await driver.cancelFieldReplacement();
    await driver.pickPlacement('energyLine');
    expect(driver.stage).toBe('pickFieldReplacement');
    const hand = driver.field('0').hand.length;
    await driver.pickFieldReplacement('energy-0');
    expect(driver.stage).toBe('main');
    expect(driver.field('0').hand).toHaveLength(hand + 2);
    expect(driver.field('0').energyLine.filter((c) => c.gameCardId === ids[0])).toHaveLength(1);
  });
});
