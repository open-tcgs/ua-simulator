import { expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { ChoiceCountShape } from '../../types/abilities/choiceCount';
import { finishChoice, startOptionalMenu } from './optionalMenu';

it.each([
  [0, 3],
  [1, 0],
  [1, 3],
  [2, 3],
  [3, 3],
  [4, 3],
])('caps optional picks for %i matches and %i valid choices', (count, validCount) => {
  const choices = ['one', 'two', 'three'].map((id) => ({ id, description: id, actions: [] }));
  const ability = createTestAbility({
    minChoices: 0,
    maxChoices: {
      source: 'fieldCount',
      baseValue: 0,
      perCount: 1,
      restrictions: { affinity: 'Sample' },
    },
    choices,
  });
  const pending = { ability, sourceCardId: 'source', playerId: '0' };
  const G = createTestGameState({
    activeResolution: { phase: 'CHOOSING_BRANCH', ability, playerId: '0' },
    pendingAbilities: [pending],
  });
  G.playerField.frontLine = [createTestCard({ gameCardId: 'source', affinities: 'Other' })];
  G.playerField.energyLine = Array.from({ length: count }, (_, index) =>
    createTestCard({ gameCardId: String(index), affinities: 'Sample' }),
  );
  const result = startOptionalMenu(G, pending, choices.slice(0, validCount), 2);
  expect(G.activeResolution?.lastActionResultCount).toBe(2);
  if (!count || !validCount) {
    expect(result).toBeUndefined();
    expect(G.activeResolution?.selectedChoiceId).toBe(finishChoice.id);
  } else {
    expect(result).toMatchObject({ stage: 'pickAbilityChoice' });
    expect(G.activeResolution?.choiceSelectionLimit).toBe(Math.min(validCount, count));
  }
});

it.each([
  [undefined, true],
  ['self', true],
  ['opponent', false],
  ['any', false],
] as const)('validates the field owner for optional menus (%s)', (targetField, accepted) => {
  const result = ChoiceCountShape.maxChoices.safeParse({
    source: 'fieldCount',
    baseValue: 0,
    perCount: 1,
    restrictions: { targetField },
  });
  expect(result.success).toBe(accepted);
});
