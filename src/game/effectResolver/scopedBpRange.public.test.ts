import { expect, it } from 'vitest';
import { createTestCard, GameTestDriver } from '../test';
import type { EffectAction } from '../../types/actions/publicTypes';
import type { CardRestrictions } from '../../types/rules/restrictions/schema';
import { ModifyNextBpRangeActionSchema } from '../../types/actions/modifyNextBpRange';

const grant = { type: 'modifyNextBpRange', amount: 1000, targetField: 'opponent' } as const;
const range: CardRestrictions = {
  type: 'character',
  targetField: 'any',
  zones: ['frontLine', 'energyLine'],
  bpMax: 2500,
};
function scenario(choices: EffectAction[], bonus: EffectAction = grant) {
  const d = new GameTestDriver().setTurn('0').setLife('0', 5).setLife('1', 5);
  d.addCard(
    createTestCard({
      power: 4000,
      abilities: [{ id: 'grant', timing: 'activateMain', actions: [bonus, ...choices] }],
    }),
    { id: 'source', zone: 'frontLine' },
  );
  for (const player of ['0', '1'] as const) {
    d.addCard(createTestCard({ power: 2500 }), {
      id: player + '-small',
      zone: 'frontLine',
      player,
    });
    d.addCard(createTestCard({ power: 3500 }), {
      id: player + '-large',
      zone: 'energyLine',
      player,
    });
  }
  return d;
}
const choose: EffectAction = {
  type: 'chooseTarget',
  target: 'choice',
  count: 1,
  restrictions: range,
};
const eligible = ['0-small', '1-large', '1-small'];
it.each(['single', 'exact', 'range'] as const)(
  'spends only on the selected opposing character in a %s choice',
  async (mode) => {
    const choice: EffectAction =
      mode === 'single'
        ? choose
        : {
            type: 'chooseTarget',
            target: 'choice',
            count: 1,
            targetGroups: [
              mode === 'exact'
                ? { count: 1, restrictions: range }
                : { minCount: 1, maxCount: 1, restrictions: range },
            ],
          };
    const d = scenario([choice, choice, choose]);
    await d.activateMainAbility('source');
    expect(d.resolution?.validTargets?.slice().sort()).toEqual(eligible);
    await d.pickTargets(['0-small']);
    expect(d.resolution?.validTargets?.slice().sort()).toEqual(eligible);
    await d.pickTargets(['1-large']);
    expect(d.resolution?.validTargets?.slice().sort()).toEqual(['0-small', '1-small']);
    await d.pickTargets(['1-small']);
  },
);
it('keeps the bonus through an empty selection and unrelated opponent choice, then spends on a printed-range target', async () => {
  const d = scenario([
    { ...choose, restrictions: { ...range, minSelection: 0 } },
    { ...choose, restrictions: { ...range, bpMax: undefined } },
    choose,
    choose,
  ]);
  await d.activateMainAbility('source');
  await d.pickTargets([]);
  await d.pickTargets(['1-large']);
  expect(d.resolution?.validTargets).toContain('1-large');
  await d.pickTargets(['1-small']);
  expect(d.resolution?.validTargets).not.toContain('1-large');
  await d.pickTargets(['1-small']);
});
it('accepts only the documented sides', () => {
  for (const targetField of ['self', 'opponent', 'any'])
    expect(ModifyNextBpRangeActionSchema.parse({ ...grant, targetField })).toMatchObject({
      targetField,
    });
  expect(ModifyNextBpRangeActionSchema.safeParse({ ...grant, targetField: 'all' }).success).toBe(
    false,
  );
});

it.each([
  ['exact', false],
  ['range', false],
  ['exact', true],
  ['range', true],
] as const)('applies an unscoped bonus to the %s picker (turn=%s)', async (mode, turn) => {
  const group =
    mode === 'exact'
      ? { count: 1, restrictions: range }
      : { minCount: 1, maxCount: 1, restrictions: range };
  const d = scenario(
    [{ type: 'chooseTarget', target: 'choice', count: 1, targetGroups: [group] }, choose],
    turn
      ? { type: 'modifyNextBpRange', amount: 1000, duration: 'turn', useLimit: 'unlimited' }
      : { type: 'modifyNextBpRange', amount: 1000 },
  );
  await d.activateMainAbility('source');
  expect(d.resolution?.validTargets).toContain('0-large');
  expect(d.resolution?.validTargets).toContain('1-large');
  expect(d.resolution?.validTargets).not.toContain('source');
  await d.pickTargets(['1-large']);
  expect(d.resolution?.validTargets?.includes('0-large')).toBe(turn);
  await d.pickTargets([turn ? '0-large' : '0-small']);
});
