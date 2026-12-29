import { expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import type { EffectAction } from '../../types/actions/publicTypes';
import { ModifyNextBpRangeActionSchema } from '../../types/actions/modifyNextBpRange';

import { getOperationFieldEffects } from './operationFieldEffects';
const turnRange = {
  type: 'modifyNextBpRange',
  amount: 1000,
  duration: 'turn',
  useLimit: 'unlimited',
} as const;
const removal: EffectAction = {
  type: 'sideline',
  target: 'opponentChoice',
  restrictions: { type: 'character', zones: ['frontLine'], bpMax: 2500 },
};
function scenario() {
  const d = new GameTestDriver()
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5)
    .updateAvailableAp('0', 1);
  d.addCard(
    createTestCard({
      type: 'event',
      color: 'red',
      apCost: 1,
      requiredEnergy: 1,
      power: null,
      abilities: [
        { id: 'range', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }, turnRange] },
      ],
    }),
    { id: 'event', zone: 'hand' },
  );
  d.addEnergy('0', 1, 'red');
  for (let i = 0; i < 5; i++)
    for (const player of ['0', '1'] as const)
      d.addCard(createTestCard(), { id: 'deck-' + player + '-' + i, zone: 'deck', player });
  d.addCard(
    createTestCard({
      power: 3500,
      abilities: [{ id: 'remove', timing: 'activateMain', actions: [removal] }],
    }),
    { id: 'source', zone: 'frontLine' },
  );
  d.addCard(createTestCard({ power: 2500 }), { id: 'small', zone: 'frontLine' });
  for (const [id, power] of [
    ['a', 3500],
    ['b', 3500],
    ['c', 3500],
    ['printed', 2500],
  ] as const)
    d.addCard(createTestCard({ power }), { id, zone: 'frontLine', player: '1' });
  return d;
}
it('applies a resolved Event to multiple separate choices and expires on the next turn', async () => {
  const d = scenario();
  const hand = d.getSeed().playerField.hand.length;
  await d.playCard('event', 'frontLine');
  expect(d.isInZone('event', 'sidelined', '0')).toBe(true);
  expect(d.field('0').hand).toHaveLength(hand);
  for (const id of ['a', 'b']) {
    await d.activateMainAbility('source');
    expect(d.resolution?.validTargets).toContain(id);
    await d.pickTargets([id]);
    expect(d.isInZone(id, 'sidelined', '1')).toBe(true);
  }
  expect(getOperationFieldEffects(d.G, 'bpRangeModifier', '0')).toHaveLength(1);
  await d.advanceTurn('0');
  expect(d.ctx.currentPlayer).toBe('1');
  expect(getOperationFieldEffects(d.G, 'bpRangeModifier', '0')).toEqual([]);
  await d.advanceTurn('1');
  await d.activateMainAbility('source');
  expect(d.resolution?.validTargets).toEqual(['printed']);
  await d.pickTargets(['printed']);
  expect(d.isInZone('c', 'frontLine', '1')).toBe(true);
});
it('leaves an opposing response at its printed ceiling during the same turn', async () => {
  const d = scenario();
  d.addCard(
    createTestCard({
      abilities: [
        {
          id: 'respond',
          timing: 'onSidelined',
          conditions: [
            { type: 'isNotSource' },
            { type: 'zoneCheck', checkProperty: 'previousZone', value: 'frontLine' },
          ],
          actions: [removal],
        },
      ],
    }),
    { id: 'observer', player: '1', zone: 'energyLine' },
  );
  await d.playCard('event', 'frontLine');
  await d.activateMainAbility('source');
  await d.pickTargets(['a']);
  expect(d.getStoreState('1').G.activeResolution?.validTargets).toEqual(['small']);
  await d.pickTargets(['small'], '1');
  expect(d.isInZone('source', 'frontLine', '0')).toBe(true);
});
it('accepts turn-only repetition with no change to the absent limit', () => {
  expect(ModifyNextBpRangeActionSchema.safeParse(turnRange).success).toBe(true);
  expect(
    ModifyNextBpRangeActionSchema.safeParse({ ...turnRange, duration: 'permanent' }).success,
  ).toBe(false);
  expect(ModifyNextBpRangeActionSchema.safeParse({ ...turnRange, useLimit: 2 }).success).toBe(
    false,
  );
});
