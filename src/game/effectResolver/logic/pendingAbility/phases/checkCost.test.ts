import { PendingAbility } from '@core-types';
import { describe, it, expect } from 'vitest';
import { handleCheckCost } from './checkCost';
import { createTestCard, createTestGameState } from '../../../../test/factories';

describe('handleCheckCost', () => {
  it('excludes the source from an interactive hand cost using its actual context', () => {
    const G = createTestGameState();
    G.playerField.hand = [
      createTestCard({ gameCardId: 'source' }),
      createTestCard({ gameCardId: 'payment' }),
    ];
    G.activeResolution = { phase: 'CHECKING_COST' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'hand-response',
        timing: 'onRevealed',
        cost: { placeFromHandToSideline: true, discardRestrictions: { excludeSource: true } },
        actions: [],
      },
    };
    handleCheckCost(G, pending, '0', 0);
    expect(G.activeResolution.validTargets).toEqual(['payment']);
  });

  it('does not skip an optional AP reveal before its deck window exists', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'reveal-play',
        timing: 'onAttack',
        optional: true,
        cost: { ap: 1 },
        actions: [
          { type: 'lookAtTopDeck', lookId: 'revealed-card', count: 1, visibility: 'reveal' },
          {
            type: 'playLookedCards',
            lookId: 'revealed-card',
            selectionMin: 0,
            selectionMax: 1,
            restrictions: { name: 'Researcher', fulfillsRequiredEnergy: true },
          },
        ],
      },
    };

    handleCheckCost(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE');
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('should transition to CHECKING_PREAMBLE if costPaid is true', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
      costPaid: true,
    };

    handleCheckCost(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE');
  });

  it('should transition to CHECKING_PREAMBLE if no interactive cost is needed', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };

    handleCheckCost(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE');
  });

  it('should keep once-per-turn no-cost abilities marked after cost check', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.turnHistory.usedAbilities = ['a1'];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [], oncePerTurn: true },
      costPaid: true,
    };

    handleCheckCost(G, pending, '0', 0);

    expect(G.turnHistory.usedAbilities).toEqual(['a1']);
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE');
  });

  it('should return WAITING_FOR_INPUT if interactive cost is needed and not paying yet', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };

    const card = createTestCard({ gameCardId: 'c1' });
    G.playerField.hand = [card];

    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        cost: { discardRestrictions: { type: 'character' } },
        actions: [],
      },
    };

    const result = handleCheckCost(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution.isPayingCost).toBe(true);
    expect(G.activeResolution.validTargets).toEqual(['c1']);
  });

  it('offers matching field cards for a sidelineTarget cost', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'match', affinities: 'Kurotsuchi Corpse Unit' }),
      createTestCard({ gameCardId: 'other', affinities: 'Other' }),
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'sideline-field-cost',
        timing: 'activateMain',
        cost: { sidelineTarget: { restrictions: { affinity: 'Kurotsuchi Corpse Unit' } } },
        actions: [],
      },
    };

    expect(handleCheckCost(G, pending, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution.validTargets).toEqual(['match']);
  });

  it('offers sideline cards for a counted sideline-removal cost', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.sidelined = [
      createTestCard({ gameCardId: 's1' }),
      createTestCard({ gameCardId: 's2' }),
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'counted-removal-cost',
        timing: 'activateMain',
        cost: { removeFromSidelineToRemoval: { count: 2 } },
        actions: [],
      },
    };

    expect(handleCheckCost(G, pending, '0', 0)).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution.validTargets).toEqual(['s1', 's2']);
  });

  it('should transition to CHECKING_PREAMBLE if interactive cost is needed but no valid targets', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.hand = [];

    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        cost: { discardRestrictions: { type: 'character' } },
        actions: [],
      },
    };

    handleCheckCost(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('CHECKING_PREAMBLE');
  });

  it('should not request hand targets when a dynamic sideline cost resolves to zero', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-1' })];
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'source-1', name: 'SampleCW', affinities: "Shopkeeper's" }),
      createTestCard({ gameCardId: 'ally-1', name: 'SampleFL Shopkeeper', affinities: "Shopkeeper's" }),
    ];

    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source-1',
      ability: {
        id: 'a1',
        timing: 'activateMain',
        cost: {
          placeFromHandToSideline: true,
          dynamicSidelineCount: {
            source: 'zoneAggregate',
            zone: 'field',
            targetField: 'self',
            mode: 'distinct',
            distinctBy: 'name',
            restrictions: { affinity: "Shopkeeper's" },
            baseValue: 2,
            perCount: -1,
          },
        },
        actions: [],
      },
    };

    expect(handleCheckCost(G, pending, '0', 0)).toBeUndefined();
    expect(G.activeResolution).toMatchObject({ phase: 'CHECKING_PREAMBLE' });
    expect(G.activeResolution?.isPayingCost).toBeUndefined();
  });

  it('should skip an optional ability before cost payment if the follow-up interactive action has no valid targets', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-1', type: 'character' })];
    G.pendingAbilities = [];

    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onAttack',
        optional: true,
        cost: { placeFromHandToSideline: true },
        actions: [
          {
            type: 'playCard',
            target: 'choice',
            restrictions: {
              name: 'Pilot One',
              zones: ['sidelined'],
            },
          },
        ],
      },
    };
    G.pendingAbilities.push(pending);

    const result = handleCheckCost(G, pending, '0', 0);

    expect(result).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.activeResolution).toBeUndefined();
  });

  it('should expose the first restTarget targetGroup for ordered cost selection', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHECKING_COST' };
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'source-1' }),
      createTestCard({ gameCardId: 'silverfang-1', name: 'SampleEJ', restForDuration: 0 }),
      createTestCard({ gameCardId: 'bomb-1', name: 'Bomb', restForDuration: 0 }),
    ];

    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source-1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        cost: {
          restTarget: {
            targetGroups: [
              { label: 'SampleEJ', restrictions: { name: 'SampleEJ' } },
              { label: 'Bomb', restrictions: { name: 'Bomb' } },
            ],
          },
        },
        actions: [],
      },
    };

    const result = handleCheckCost(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
      playerId: '0',
    });
    expect(G.activeResolution.validTargets).toEqual(['silverfang-1']);
    expect(G.activeResolution.costTargetGroupIndex).toBe(0);
    expect(G.activeResolution.costTargetGroupLabel).toBe('SampleEJ');
  });
});
