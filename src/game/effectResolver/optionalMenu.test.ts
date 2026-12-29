import { expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import { finishChoice, startOptionalMenu } from './optionalMenu';

it.each([0, 1, 2, 3, 4])('limits optional picks to %i matching field cards', (count) => {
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
  const result = startOptionalMenu(G, pending, choices, 0);
  if (!count) {
    expect(result).toBeUndefined();
    expect(G.activeResolution?.selectedChoiceId).toBe(finishChoice.id);
  } else {
    expect(result).toMatchObject({ stage: 'pickAbilityChoice' });
    expect(G.activeResolution?.choiceSelectionLimit).toBe(Math.min(3, count));
  }
});
