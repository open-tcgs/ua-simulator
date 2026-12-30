import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';
import { setupClient, waitForSync } from '../test/test-utils';

describe('ability choice stage ownership', () => {
  it('rejects a non-stage-owner choice and accepts the same guarded choice from the owner', async () => {
    const source = createTestCard({ gameCardId: 'choice-owner-source' });
    const ability = createTestAbility({
      id: 'choice-owner-ability',
      timing: 'onPlayed',
      choices: [
        { id: 'choice-a', description: 'Choice A', actions: [] },
        { id: 'choice-b', description: 'Choice B', actions: [] },
      ],
    });
    const decision = { decisionId: 'choice-owner-decision', revision: 0 };
    const initialState = createTestGameState({
      setupComplete: true,
      stage: 'pickAbilityChoice',
      playerId: '0',
      playerField: createTestField({
        frontLine: [source],
        life: [createTestCard({ gameCardId: 'choice-owner-life' })],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'choice-non-owner-life' })],
      }),
      pendingAbilities: [
        {
          ability,
          sourceCardId: source.gameCardId,
          playerId: '0',
          costPaid: true,
        },
      ],
      activeResolution: {
        ability,
        sourceCardId: source.gameCardId,
        playerId: '0',
        phase: 'CHOOSING_BRANCH',
        actionIndex: 0,
        choices: ability.choices?.map(({ id, description }) => ({ id, description })),
        resolutionDecision: decision,
      },
    });
    const { p0, p1 } = await setupClient(initialState);

    p1.moves.pickChoice('choice-a', decision);
    await waitForSync();

    let state = p0.store.getState().G;
    expect(state.activeResolution?.selectedChoiceId).toBeUndefined();
    expect(state.pendingAbilities).toHaveLength(1);
    expect(state.stage).toBe('pickAbilityChoice');

    p0.moves.pickChoice('choice-a', decision);
    await waitForSync();

    state = p0.store.getState().G;
    expect(state.pendingAbilities).toHaveLength(0);
    expect(state.activeResolution).toBeUndefined();
    expect(state.stage).toBe('main');
  });
});
