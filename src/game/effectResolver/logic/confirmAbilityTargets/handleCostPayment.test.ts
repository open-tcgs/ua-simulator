import { describe, it, expect } from 'vitest';
import { handleCostPayment } from './handleCostPayment';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
  createTestTriggerBuffer,
} from '../../../test/factories';

describe('handleCostPayment', () => {
  it('should return INVALID if no active resolution', () => {
    const G = createTestGameState({
      activeResolution: undefined,
    });
    const pending = createTestTriggerBuffer({
      ability: createTestAbility(),
      sourceCardId: 's1',
      playerId: '0',
    });
    const result = handleCostPayment(G, pending);
    expect(result.status).toBe('INVALID');
  });

  it('should return INVALID if no targets', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility(),
        targets: [],
      },
    });
    const pending = createTestTriggerBuffer({
      ability: createTestAbility(),
      sourceCardId: 's1',
      playerId: '0',
    });
    const result = handleCostPayment(G, pending);
    expect(result.status).toBe('INVALID');
  });

  it('should successfully pay cost and continue ability resolution', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ cost: { ap: 1 } }),
        targets: ['target-1'],
        isPayingCost: true,
        lastActionResultCount: 2,
      },
      playerField: createTestField({
        apAvailable: 1,
      }),
      pendingAbilities: [
        {
          ability: createTestAbility({ cost: { ap: 1 } }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const pending = G.pendingAbilities[0];
    const result = handleCostPayment(G, pending);

    expect(result.status).toBe('CONTINUE');
    expect(pending.costPaid).toBe(true);
    expect(G.activeResolution).toBeDefined();
    expect(G.activeResolution?.isPayingCost).toBe(false);
    expect(G.activeResolution?.targets).toEqual([]);
    expect(G.activeResolution?.validTargets).toBeUndefined();
    expect(G.playerField.apAvailable).toBe(0);
    if (result.status === 'CONTINUE') {
      expect(result.initialCount).toBe(2);
    }
  });

  it('should return INVALID if cost payment fails', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ cost: { ap: 1 } }),
        targets: ['target-1'],
        isPayingCost: true,
      },
      playerField: createTestField({
        apAvailable: 0,
      }),
      pendingAbilities: [
        {
          ability: createTestAbility({ cost: { ap: 1 } }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const pending = G.pendingAbilities[0];
    const result = handleCostPayment(G, pending);

    expect(result.status).toBe('INVALID');
    expect(pending.costPaid).toBeFalsy();
  });

  it('should pay all selected hand cards when sidelineCount is greater than one', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          cost: { placeFromHandToSideline: true, sidelineCount: 2 },
        }),
        targets: ['target-1', 'target-2'],
        isPayingCost: true,
      },
      playerField: createTestField({
        hand: [
          createTestCard({ gameCardId: 'target-1' }),
          createTestCard({ gameCardId: 'target-2' }),
        ],
      }),
      pendingAbilities: [
        {
          ability: createTestAbility({
            cost: { placeFromHandToSideline: true, sidelineCount: 2 },
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const pending = G.pendingAbilities[0];
    const result = handleCostPayment(G, pending);

    expect(result.status).toBe('CONTINUE');
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.sidelined.map((c) => c.gameCardId)).toEqual(['target-1', 'target-2']);
  });
});
