import { expect, it } from 'vitest';
import { createTestCard, createTestField, GameTestDriver } from '../test';
import { CardAbilitySchema } from '../../types/actions/schemas';
import type { CardAbility } from '../../types/actions/publicTypes';
const menu: CardAbility = {
  id: 'upgrade',
  timing: 'activateMain',
  oncePerTurn: true,
  resolveActionsBeforeChoice: true,
  minChoices: 0,
  maxChoices: 1,
  choiceCountUpgrade: { resultKey: 'pitch', maxChoices: 2 },
  actions: [
    {
      type: 'sideline',
      target: 'choice',
      count: 1,
      saveResultAs: 'pitch',
      restrictions: { targetField: 'self', zones: ['hand'], minSelection: 0, maxSelection: 1 },
    },
  ],
  choices: [
    {
      id: 'first',
      description: 'Boost an ally',
      actions: [
        {
          type: 'modifyBP',
          target: 'choice',
          amount: 1000,
          duration: 'turn',
          restrictions: { zones: ['frontLine'], targetField: 'self', minSelection: 1 },
        },
      ],
    },
    {
      id: 'second',
      description: 'Reduce an enemy',
      actions: [
        {
          type: 'modifyBP',
          target: 'opponentChoice',
          amount: -1000,
          duration: 'turn',
          restrictions: { zones: ['frontLine'], targetField: 'opponent', minSelection: 1 },
        },
      ],
    },
    {
      id: 'third',
      description: 'Boost self',
      actions: [{ type: 'modifyBP', target: 'self', amount: 2000, duration: 'turn' }],
    },
  ],
};
function setup(hand = true) {
  const d = new GameTestDriver(undefined, { playerField: createTestField({ hand: [] }) })
    .setTurn('0')
    .setLife('0', 5)
    .setLife('1', 5);
  d.addCard(createTestCard({ power: 3000, abilities: [menu] }), {
    id: 'source',
    zone: 'frontLine',
  });
  d.addCard(createTestCard({ power: 3000 }), { id: 'enemy', zone: 'frontLine', player: '1' });
  if (hand) d.addCard(createTestCard(), { id: 'hand', zone: 'hand' });
  return d;
}
it('offers an unpaid menu after an empty pitch, including stop', async () => {
  const d = setup();
  await d.activateMainAbility('source');
  await d.pickTargets([]);
  expect(d.resolution?.choices?.map((c) => c.id)).toContain('finish-choice-selection');
  await d.pickChoice('third');
  expect(d.getPower('source')).toBe(5000);
  expect(d.isInZone('hand', 'hand', '0')).toBe(true);
  expect(d.resolution).toBeFalsy();
});
it('resolves distinct branches in printed order and rejects duplicate, stale and invalid picks', async () => {
  const d = setup();
  await d.activateMainAbility('source');
  await d.pickTargets(['hand']);
  expect(d.isInZone('hand', 'sidelined', '0')).toBe(true);
  const stale = d.resolution?.resolutionDecision;
  expect(stale).toBeDefined();
  await d.pickChoice('second');
  expect(d.getPower('enemy')).toBe(3000);
  expect(d.resolution?.selectedChoiceIds).toEqual(['second']);
  expect(d.resolution?.choices?.map((c) => c.id)).toEqual([
    'first',
    'third',
    'finish-choice-selection',
  ]);
  await expect(d.pickChoice('second')).rejects.toThrow();
  await expect(d.pickChoice('first', '0', stale)).rejects.toThrow();
  await expect(d.pickChoice('forged')).rejects.toThrow();
  await d.pickChoice('first');
  expect(d.resolution?.selectedChoiceIds).toBeUndefined();
  expect(d.resolution?.choiceSelectionLimit).toBeUndefined();
  expect(d.resolution?.validTargets).toEqual(['source']);
  await d.pickTargets(['source']);
  expect(d.getPower('source')).toBe(4000);
  await d.pickTargets(['enemy']);
  expect(d.getPower('enemy')).toBe(2000);
  expect(d.resolution).toBeFalsy();
});
it.each([0, 1])('can stop after %i paid picks', async (n) => {
  const d = setup();
  await d.activateMainAbility('source');
  await d.pickTargets(['hand']);
  if (n) await d.pickChoice('third');
  await d.pickChoice('finish-choice-selection');
  expect(d.getPower('source')).toBe(n ? 5000 : 3000);
  expect(d.isInZone('hand', 'sidelined', '0')).toBe(true);
  expect(d.resolution).toBeFalsy();
  await expect(d.activateMainAbility('source')).rejects.toThrow();
});
it('preserves one optional pick without any hand cards', async () => {
  const d = setup(false);
  await d.activateMainAbility('source');
  expect(d.resolution?.choices?.some((choice) => choice.id !== 'finish-choice-selection')).toBe(
    true,
  );
  await d.pickChoice('finish-choice-selection');
  expect(d.resolution).toBeFalsy();
  expect(d.getPower('source')).toBe(3000);
});
it('starts a second source with a fresh limit and no selected options', async () => {
  const d = setup();
  d.addCard(createTestCard({ power: 3000, abilities: [{ ...menu, id: 'other-upgrade' }] }), {
    id: 'other',
    zone: 'energyLine',
  });
  await d.activateMainAbility('source');
  await d.pickTargets(['hand']);
  await d.pickChoice('third');
  await d.pickChoice('finish-choice-selection');
  await d.activateMainAbility('other');
  expect(d.resolution?.choiceSelectionLimit).toBe(1);
  expect(d.resolution?.selectedChoiceIds).toEqual([]);
  await d.pickChoice('third');
  expect(d.getPower('other')).toBe(5000);
  expect(d.resolution).toBeFalsy();
});
it('validates optional payment and distinct authored options', () => {
  expect(CardAbilitySchema.safeParse(menu).success).toBe(true);
  for (const invalid of [
    { maxChoices: 3 },
    { resolveActionsBeforeChoice: false },
    { actions: [] },
    { choices: [menu.choices![0], menu.choices![0]] },
    { choiceCountUpgrade: { resultKey: 'other', maxChoices: 2 } },
  ]) {
    expect(CardAbilitySchema.safeParse({ ...menu, ...invalid }).success).toBe(false);
  }
});
