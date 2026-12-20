import { describe, it, expect } from 'vitest';
import {
  createTestGameState,
  createTestCard,
  createTestField,
  createTestAbility,
} from '../test/factories';
import { resolvePendingAbilityQueue } from './logic/pendingAbility/resolvePendingAbilityQueue';
import { selectAbilityTarget } from './logic/abilityMoves/abilityInputHandlers';
import { getActiveResolutionDecisionToken, PendingAbility } from '@core-types';

describe('conditionalCount Integration', () => {
  // ... (rest of the tests)
  it('should use conditionalCount in draw action', () => {
    const fixtureFW = createTestCard({ name: 'FixtureFW', gameCardId: 'fixtureFW' });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [fixtureFW],
        deck: [
          createTestCard({ gameCardId: 'd1' }),
          createTestCard({ gameCardId: 'd2' }),
          createTestCard({ gameCardId: 'd3' }),
        ],
      }),
    });

    const ability = createTestAbility({
      actions: [
        {
          type: 'draw',
          count: 1,
          conditionalCount: [
            {
              conditions: [{ type: 'cardExists', targetCardName: 'FixtureFW' }],
              count: 2,
            },
          ],
        },
      ],
    });

    const pending: PendingAbility = {
      ability,
      sourceCardId: 'source',
      playerId: '0',
    };

    G.pendingAbilities = [pending];

    resolvePendingAbilityQueue(G, '0');

    // Should have drawn 2 cards instead of 1
    expect(G.playerField.hand).toHaveLength(2);
    expect(G.playerField.deck).toHaveLength(1);
  });

  it('should convert interactive choice to automatic all when count is "all"', () => {
    const fixtureFW = createTestCard({ name: 'FixtureFW', gameCardId: 'fixtureFW' });
    const t1 = createTestCard({ gameCardId: 't1', name: 'Target' });
    const t2 = createTestCard({ gameCardId: 't2', name: 'Target' });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [fixtureFW, t1, t2],
      }),
    });

    const ability = createTestAbility({
      actions: [
        {
          type: 'sideline',
          target: 'all',
          restrictions: { name: 'Target' },
        },
      ],
    });

    G.pendingAbilities = [
      {
        ability,
        sourceCardId: 'source',
        playerId: '0',
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');
    // Should NOT be waiting for input because it became an "all" action
    expect(result).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.activeResolution).toBeUndefined();

    // Both targets should be sidelined
    expect(G.playerField.sidelined).toHaveLength(2);
    expect(G.playerField.frontLine.filter(Boolean)).toHaveLength(1); // Only FixtureFW remains
  });

  it('should respect increased count in interactive choice', () => {
    const fixtureFW = createTestCard({ name: 'FixtureFW', gameCardId: 'fixtureFW' });
    const t1 = createTestCard({ gameCardId: 't1', name: 'Target' });
    const t2 = createTestCard({ gameCardId: 't2', name: 'Target' });
    const t3 = createTestCard({ gameCardId: 't3', name: 'Target' });

    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [fixtureFW, t1, t2, t3],
      }),
    });

    const ability = createTestAbility({
      actions: [
        {
          type: 'sideline',
          target: 'choice',
          count: 2,
          restrictions: { name: 'Target' },
        },
      ],
    });

    G.pendingAbilities = [
      {
        ability,
        sourceCardId: 'source',
        playerId: '0',
      },
    ];

    const result = resolvePendingAbilityQueue(G, '0');

    // Should be waiting for input
    expect(result?.status).toBe('WAITING_FOR_INPUT');
    expect(result?.stage).toBe('pickAbilityTarget');

    // Now try to select 2 targets.
    // Select first target
    selectAbilityTarget(
      G,
      't1',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    expect(G.activeResolution?.targets).toHaveLength(1);

    // Select second target (should be allowed now because count is 2)
    selectAbilityTarget(
      G,
      't2',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    expect(G.activeResolution?.targets).toHaveLength(2);

    // Select third target (should NOT be allowed as count is 2)
    const res = selectAbilityTarget(
      G,
      't3',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    expect(res).toBe('INVALID_MOVE');
    expect(G.activeResolution?.targets).toHaveLength(2);
  });
});
