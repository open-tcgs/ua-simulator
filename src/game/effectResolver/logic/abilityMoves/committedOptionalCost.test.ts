import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestGameState } from '../../../test/factories';
import { canSkipPendingAbility, skipPendingAbility } from './abilityInputHandlers';
import { cancelFieldReplacement, cancelPendingPlayCard } from './placementOrchestration';
import { INVALID_MOVE } from '@core-types';

const ability = createTestAbility({
  optional: true,
  cost: { placeFromHandToSideline: true },
  actions: [{ type: 'playCard', target: 'self', playState: 'resting' }],
});

describe('committed optional paid branch', () => {
  it.each([false, true])(
    'rejects abandonment before or after cost payment (paid=%s)',
    (costPaid) => {
      const G = createTestGameState({
        stage: costPaid ? 'resolveAbilities' : 'pickAbilityTarget',
        pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0', costPaid }],
        activeResolution: {
          ability,
          sourceCardId: 'source',
          playerId: '0',
          selectedChoiceId: 'accept',
          isPayingCost: !costPaid,
          phase: costPaid ? 'ITERATING_ACTIONS' : 'CHECKING_COST',
          actionIndex: 0,
        },
        pendingPlayCard: {
          cardId: 'source',
          playerId: '0',
          resting: true,
          targetZone: 'frontLine',
          resolutionDecision: { decisionId: 'placement', revision: 0 },
        },
      });
      const before = structuredClone(G);
      expect(canSkipPendingAbility(G)).toBe(false);
      expect(skipPendingAbility(G)).toBe(INVALID_MOVE);
      expect(cancelPendingPlayCard(G, '0')).toBe(INVALID_MOVE);
      expect(cancelFieldReplacement(G, { decisionId: 'placement', revision: 0 })).toBe(
        INVALID_MOVE,
      );
      expect(G).toEqual(before);
    },
  );

  it('allows decline before the paid branch is selected', () => {
    const G = createTestGameState({
      stage: 'resolveAbilities',
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
      activeResolution: { ability, playerId: '0', phase: 'AWAITING_OPTIONAL_CONFIRM' },
    });
    expect(canSkipPendingAbility(G)).toBe(true);
    expect(skipPendingAbility(G)).toEqual({ skipped: true });
    expect(G.pendingAbilities).toHaveLength(0);
  });
});
