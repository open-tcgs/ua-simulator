import { expect, it } from 'vitest';
import { createTestCard, createTestEvents, createTestField, GameTestDriver } from '../test';
import { getActiveResolutionDecisionToken } from '@core-types';
import type { EffectAction } from '../../types/actions/publicTypes';
import { pickTargetMoves } from '../stages/ability';
import { getMaxSelectionCount } from './logic/abilityMoves/counts/getMaxSelectionCount';

const dynamic = {
  source: 'fieldCount',
  baseValue: 1,
  perCount: 1,
  restrictions: { name: 'Counted' },
} as const;
const sideline: EffectAction = {
  type: 'sideline',
  target: 'opponentChoice',
  dynamicCount: dynamic,
  restrictions: { type: 'character', zones: ['frontLine'], minSelection: 0 },
};
function scenario(action: EffectAction) {
  const d = new GameTestDriver(undefined, {
    playerField: createTestField(),
    playerTwoField: createTestField(),
  })
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5);
  d.addCard(
    createTestCard({
      name: 'Counted',
      abilities: [{ id: 'scaled', timing: 'activateMain', actions: [action] }],
    }),
    { id: 'source', zone: 'frontLine' },
  );
  for (const id of ['a', 'b', 'c'])
    d.addCard(createTestCard({ power: 3000 }), { id, zone: 'frontLine', player: '1' });
  return d;
}
it('retains two picks when dynamicCount alone grants two, rejects a third and resolves both', async () => {
  const d = scenario(sideline);
  await d.activateMainAbility('source');
  await d.pickTarget('a');
  await d.pickTarget('b');
  expect(d.resolution?.targets).toEqual(['a', 'b']);
  await expect(d.pickTarget('c')).rejects.toThrow();
  expect(d.resolution?.targets).toEqual(['a', 'b']);
  await d.confirmAbilityTargets();
  expect(d.isInZone('a', 'sidelined', '1')).toBe(true);
  expect(d.isInZone('b', 'sidelined', '1')).toBe(true);
  expect(d.isInZone('c', 'frontLine', '1')).toBe(true);
});
it.each([{ allowedSelectionCounts: undefined }, { allowedSelectionCounts: [0, 2, 3] }])(
  'rejects a forged third target despite a looser explicit maximum and allowed counts %j',
  async ({ allowedSelectionCounts }) => {
    const d = scenario({
      ...sideline,
      count: 1,
      restrictions: { ...sideline.restrictions, maxSelection: 3, allowedSelectionCounts },
    });
    await d.activateMainAbility('source');
    await d.pickTarget('a');
    await d.pickTarget('b');
    const G = structuredClone(d.G);
    if (!G.activeResolution) throw Error('expected a live targeting prompt');
    G.activeResolution.targets = ['a', 'b', 'c'];
    const token = getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '');
    expect(
      pickTargetMoves.confirmAbilityTargets({ G, ctx: d.ctx, events: createTestEvents() }, token),
    ).toBe('INVALID_MOVE');
    expect(G.playerTwoField.frontLine.map((card) => card.gameCardId)).toEqual(['a', 'b', 'c']);
    await d.confirmAbilityTargets();
    expect(d.isInZone('b', 'sidelined', '1')).toBe(true);
  },
);
it('resolves both targets when a matching restriction raises the printed cap to the live count', async () => {
  const d = scenario({
    ...sideline,
    restrictions: { ...sideline.restrictions, maxSelection: 1 },
    conditionalRestrictions: [
      {
        conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
        restrictions: { maxSelection: 2 },
      },
    ],
  });
  await d.activateMainAbility('source');
  await d.pickTargets(['a', 'b']);
  expect(d.isInZone('a', 'sidelined', '1')).toBe(true);
  expect(d.isInZone('b', 'sidelined', '1')).toBe(true);
});
it('uses the smaller explicit maximum and keeps BP magnitude independent from target count', () => {
  const d = scenario(sideline);
  const cap = (action: EffectAction) => getMaxSelectionCount(d.getSeed(), action, 'source', '0');
  expect(cap({ ...sideline, count: 1, restrictions: { maxSelection: 1 } })).toBe(1);
  expect(cap({ ...sideline, dynamicCount: { ...dynamic, baseValue: 0, perCount: 0 } })).toBe(0);
  expect(
    cap({
      type: 'modifyBP',
      target: 'choice',
      count: 2,
      dynamicCount: { ...dynamic, perCount: 1000 },
    }),
  ).toBe(2);
});
