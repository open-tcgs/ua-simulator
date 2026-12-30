import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../test/factories';
import { setupClient, waitForSync } from '../test/test-utils';

describe('combat invalid queued work', () => {
  it('rejects an attack instead of retrying an unchanged invalid automatic play forever', async () => {
    const attacker = createTestCard({
      gameCardId: 'invalid-work-attacker',
      type: 'character',
      restForDuration: 0,
    });
    const prohibitedUnit = createTestCard({
      gameCardId: 'invalid-auto-play',
      type: 'character',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const queuedAbility = createTestAbility({
      id: 'invalid-work-queued-ability',
      timing: 'onAttack',
      actions: [],
    });
    const initialState = createTestGameState({
      setupComplete: true,
      stage: 'combat',
      playerId: '0',
      playerField: createTestField({
        frontLine: [attacker],
        hand: [prohibitedUnit],
        life: [createTestCard({ gameCardId: 'invalid-work-owner-life' })],
      }),
      playerTwoField: createTestField({
        life: [createTestCard({ gameCardId: 'invalid-work-opponent-life' })],
      }),
      pendingAbilities: [
        {
          ability: queuedAbility,
          sourceCardId: attacker.gameCardId,
          playerId: '0',
          costPaid: true,
        },
      ],
      pendingPlayCard: {
        cardId: prohibitedUnit.gameCardId,
        playerId: '0',
        fromZone: 'hand',
        resting: false,
        autoPlacement: 'energyLine',
      },
    });
    const { p0 } = await setupClient(initialState);

    p0.moves.startAttack(0, '0', 'frontLine');
    await waitForSync();

    const state = p0.store.getState().G;
    expect(state.combatState.attackerIndex).toBeNull();
    expect(state.playerField.frontLine[0]?.restForDuration).toBe(0);
    expect(state.pendingPlayCard?.cardId).toBe(prohibitedUnit.gameCardId);
    expect(state.pendingAbilities).toHaveLength(1);
  });
});
