import { describe, it, expect, beforeEach } from 'vitest';
import {
  clearAbilityTargets,
  canSkipPendingAbility,
  selectAbilityChoice,
  selectAbilityTarget,
  skipPendingAbility,
} from './abilityInputHandlers';
import {
  createTestGameState,
  createTestCard,
  createTestAbility,
  createTestField,
} from '../../../test/factories';
import { GameState, getActiveResolutionDecisionToken, INVALID_MOVE } from '@core-types';

describe('abilityInputHandlers - skipPendingAbility', () => {
  it('releases retained private attachments when the recovery is skipped', () => {
    const ability = createTestAbility({
      timing: 'onSidelined',
      optional: true,
      actions: [
        { type: 'moveToZone', sourceZone: 'under', target: 'choice', destinationZone: 'hand' },
      ],
    });
    const G = createTestGameState({
      pendingAbilities: [
        {
          ability,
          sourceCardId: 'departed',
          playerId: '0',
          context: { playerId: '0', triggeringCardId: 'departed' },
        },
      ],
      activeResolution: { sourceCardId: 'departed', ability, playerId: '0' },
      playerField: createTestField({
        sidelined: [
          createTestCard({
            gameCardId: 'departed',
            cardsUnder: [createTestCard({ gameCardId: 'private-leftover', visibility: 'private' })],
          }),
        ],
      }),
    });
    expect(skipPendingAbility(G)).toEqual({ skipped: true });
    expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
      'departed',
      'private-leftover',
    ]);
    expect(G.playerField.sidelined[1].visibility).toBe('public');
    expect(G.playerField.sidelined[0].cardsUnder).toEqual([]);
    expect(G.pendingAbilities).toEqual([]);
  });

  it('uses the same pure admission rule as skipPendingAbility', () => {
    const ability = createTestAbility({
      optional: true,
      actions: [{ type: 'sideline', target: 'choice', restrictions: { minSelection: 0 } }],
    });
    const G = createTestGameState({
      stage: 'resolveAbilities',
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
      activeResolution: {
        ability,
        playerId: '0',
        sourceCardId: 'source',
        phase: 'AWAITING_OPTIONAL_CONFIRM',
        actionIndex: 0,
      },
    });

    expect(canSkipPendingAbility(G)).toBe(true);
    expect(skipPendingAbility(G)).toEqual({ skipped: true });
  });

  it.each([false, true])(
    'rejects skipping an opponent decision after handoff (optional=%s)',
    (optional) => {
      const ability = createTestAbility({
        optional,
        actions: [
          { type: 'sideline', target: 'opponentDecision', restrictions: { minSelection: 1 } },
        ],
      });
      const G = createTestGameState({
        stage: 'pickAbilityTarget',
        pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
        activeResolution: {
          ability,
          playerId: '0',
          sourceCardId: 'source',
          phase: 'ITERATING_ACTIONS',
          actionIndex: 0,
          validTargets: ['opponent-front'],
          targets: [],
        },
      });
      const before = structuredClone(G);
      expect(canSkipPendingAbility(G)).toBe(false);
      expect(skipPendingAbility(G)).toBe(INVALID_MOVE);
      expect(G).toEqual(before);
    },
  );

  it('still lets the source controller decline an optional ability before target handoff', () => {
    const ability = createTestAbility({
      optional: true,
      actions: [
        { type: 'sideline', target: 'opponentDecision', restrictions: { minSelection: 1 } },
      ],
    });
    const G = createTestGameState({
      stage: 'resolveAbilities',
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
      activeResolution: {
        ability,
        playerId: '0',
        phase: 'AWAITING_OPTIONAL_CONFIRM',
        actionIndex: 0,
      },
    });
    expect(skipPendingAbility(G)).toEqual({ skipped: true });
    expect(G.pendingAbilities).toEqual([]);
    expect(G.activeResolution).toBeUndefined();
  });

  it.each([
    { minSelection: 1, canSkip: false },
    { minSelection: 0, canSkip: true },
  ])('respects the admitted target minimum ($minSelection)', ({ minSelection, canSkip }) => {
    const opponent = createTestCard({ gameCardId: 'target' });
    const ability = createTestAbility({
      timing: 'activateMain',
      requireLegalOpeningTarget: true,
      actions: [
        {
          type: 'chooseTarget',
          target: 'opponentChoice',
          resultKey: 'picked',
          count: 1,
          restrictions: { zones: ['frontLine'], targetField: 'opponent', minSelection },
        },
      ],
    });
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      playerTwoField: createTestField({ frontLine: [opponent] }),
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0', preambleChecked: true }],
      activeResolution: {
        ability,
        sourceCardId: 'source',
        playerId: '0',
        validTargets: ['target'],
        actionIndex: 0,
      },
    });
    const before = structuredClone(G);
    expect(canSkipPendingAbility(G)).toBe(canSkip);
    expect(skipPendingAbility(G)).toEqual(canSkip ? { skipped: true } : INVALID_MOVE);
    if (!canSkip) expect(G).toEqual(before);
  });

  it.each([
    { optional: false, hasTarget: true, canSkip: false },
    { optional: false, hasTarget: false, canSkip: true },
    { optional: true, hasTarget: true, canSkip: true },
  ])(
    'checks event retirement before skipping ($optional, $hasTarget)',
    ({ optional, hasTarget, canSkip }) => {
      const event = createTestCard({ gameCardId: 'event', type: 'event' });
      const target = createTestCard({ gameCardId: 'target', power: 2000 });
      const ability = createTestAbility({
        timing: 'onPlayed',
        optional,
        actions: [
          {
            type: 'sideline',
            target: 'opponentChoice',
            restrictions: { zones: ['frontLine'], bpMax: 3000, minSelection: 1 },
          },
        ],
      });
      const G = createTestGameState({
        stage: 'pickAbilityTarget',
        resolution: [event],
        playerTwoField: createTestField({ frontLine: hasTarget ? [target] : [] }),
        pendingAbilities: [{ ability, sourceCardId: event.gameCardId, playerId: '0' }],
        activeResolution: {
          ability,
          sourceCardId: event.gameCardId,
          playerId: '0',
          phase: 'ITERATING_ACTIONS',
        },
      });

      expect(canSkipPendingAbility(G)).toBe(canSkip);
    },
  );

  it('keeps the mandatory tail during a zero-target selection', () => {
    const ability = createTestAbility({
      timing: 'onPlayed',
      actions: [
        { type: 'sideline', target: 'opponentChoice', restrictions: { minSelection: 0 } },
        { type: 'draw', count: 1 },
      ],
    });
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
      activeResolution: {
        ability,
        playerId: '0',
        sourceCardId: 'source',
        actionIndex: 0,
        phase: 'ITERATING_ACTIONS',
      },
    });
    expect(canSkipPendingAbility(G)).toBe(false);
    const before = structuredClone(G);
    expect(skipPendingAbility(G)).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
  });

  it('does not abandon a required hand-to-deck movement after an optional ability has begun', () => {
    const source = createTestCard({ gameCardId: 'source' });
    const handCard = createTestCard({ gameCardId: 'hand-card' });
    const ability = createTestAbility({
      optional: true,
      actions: [
        { type: 'draw', count: 1 },
        {
          type: 'moveToZone',
          target: 'choice',
          destinationZone: 'deck',
          moveLocation: 'bottom',
          restrictions: { zones: ['hand'], minSelection: 1, maxSelection: 1 },
        },
      ],
    });
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      playerField: createTestField({ hand: [handCard] }),
      pendingAbilities: [{ ability, sourceCardId: source.gameCardId, playerId: '0' }],
      activeResolution: {
        ability,
        playerId: '0',
        sourceCardId: source.gameCardId,
        phase: 'ITERATING_ACTIONS',
        actionIndex: 1,
        validTargets: [handCard.gameCardId],
        targets: [],
      },
    });

    expect(canSkipPendingAbility(G)).toBe(false);
    expect(skipPendingAbility(G)).toBe(INVALID_MOVE);
  });

  it.each([
    {
      name: 'allows the optional ability to be declined before its first required hand movement',
      actionIndex: 0,
      minSelection: 1,
      handCards: 1,
    },
    {
      name: 'allows an explicit zero-minimum hand movement to be skipped',
      actionIndex: 1,
      minSelection: 0,
      handCards: 1,
    },
    {
      name: 'allows an impossible required hand movement to be skipped',
      actionIndex: 1,
      minSelection: 1,
      handCards: 0,
    },
  ])('$name', ({ actionIndex, minSelection, handCards }) => {
    const source = createTestCard({ gameCardId: 'source' });
    const hand = Array.from({ length: handCards }, (_, index) =>
      createTestCard({ gameCardId: `hand-${index}` }),
    );
    const movement = {
      type: 'moveToZone' as const,
      target: 'choice' as const,
      destinationZone: 'deck' as const,
      moveLocation: 'bottom' as const,
      restrictions: { zones: ['hand' as const], minSelection, maxSelection: 1 },
    };
    const ability = createTestAbility({
      optional: true,
      actions: actionIndex === 0 ? [movement] : [{ type: 'draw', count: 1 }, movement],
    });
    const G = createTestGameState({
      stage: actionIndex === 0 ? 'resolveAbilities' : 'pickAbilityTarget',
      playerField: createTestField({ hand }),
      pendingAbilities: [{ ability, sourceCardId: source.gameCardId, playerId: '0' }],
      activeResolution: {
        ability,
        playerId: '0',
        sourceCardId: source.gameCardId,
        phase: actionIndex === 0 ? 'AWAITING_OPTIONAL_CONFIRM' : 'ITERATING_ACTIONS',
        actionIndex,
        validTargets: hand.map((card) => card.gameCardId),
        targets: [],
      },
    });

    expect(canSkipPendingAbility(G)).toBe(true);
  });
});

// Mock queries to avoid dependency loops if needed,
// though we usually prefer real ones if they are pure.
// Since matchesRestrictions depends on checkCardMatch which is mostly pure,
// we'll see if we can use the real ones.

describe('abilityInputHandlers - selectAbilityTarget', () => {
  it('keeps multiple targets when a reveal defines its limit with dynamicCount alone', () => {
    const hand = ['first', 'second'].map((gameCardId) => createTestCard({ gameCardId }));
    const ability = createTestAbility({
      actions: [
        {
          type: 'reveal',
          target: 'choice',
          sourceZone: 'hand',
          dynamicCount: { source: 'handCount', baseValue: 0, perCount: 1 },
          restrictions: { zones: ['hand'], targetField: 'self', minSelection: 0 },
        },
      ],
    });
    const G = createTestGameState({
      stage: 'pickAbilityTarget',
      playerField: createTestField({ hand }),
      activeResolution: {
        ability,
        actionIndex: 0,
        playerId: '0',
        validTargets: hand.map((card) => card.gameCardId),
        targets: [],
      },
    });

    expect(selectAbilityTarget(G, 'first')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'second')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['first', 'second']);
  });

  let G: GameState;

  beforeEach(() => {
    G = createTestGameState();
  });

  it('should reject a target that does not match action restrictions', () => {
    const targetCard = createTestCard({ gameCardId: 'target-1', type: 'event' });
    G.playerField.frontLine[0] = targetCard;

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: {
              type: 'character', // Restriction: must be a character
            },
          },
        ],
      },
      targets: [],
    };

    const result = selectAbilityTarget(G, 'target-1');
    expect(result).toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toHaveLength(0);
  });

  it('should allow a target that matches action restrictions', () => {
    const targetCard = createTestCard({ gameCardId: 'target-1', type: 'character' });
    G.playerField.frontLine[0] = targetCard;

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: {
              type: 'character',
            },
          },
        ],
      },
      targets: [],
    };

    const result = selectAbilityTarget(G, 'target-1');
    expect(result).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toContain('target-1');
  });

  it('rejects a retained inline target token after the authoritative selection changes', () => {
    const first = createTestCard({ gameCardId: 'first-target', type: 'character' });
    const second = createTestCard({ gameCardId: 'second-target', type: 'character' });
    G.stage = 'pickAbilityTarget';
    G.playerField.frontLine = [first, second];
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        actions: [{ type: 'sideline', target: 'choice', restrictions: { maxSelection: 1 } }],
      },
      validTargets: [first.gameCardId, second.gameCardId],
      targets: [],
      resolutionDecision: { decisionId: 'target-decision', revision: 3 },
    };

    const token = getActiveResolutionDecisionToken(G.activeResolution, G.stage)!;
    expect(selectAbilityTarget(G, first.gameCardId, token)).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, second.gameCardId, token)).toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([first.gameCardId]);
  });

  it('clears a guarded multi-target selection and its line outcomes with a revised decision', () => {
    G.stage = 'pickAbilityTarget';
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      actionIndex: 0,
      ability: {
        id: 'multi-target',
        timing: 'onPlayed',
        actions: [{ type: 'lineMove', target: 'choice', mode: 'moveOrSwap' }],
      },
      targets: ['first', 'second'],
      lineMoveOutcomes: [
        { sourceId: 'first', kind: 'move' },
        { sourceId: 'second', kind: 'move' },
      ],
      resolutionDecision: { decisionId: 'multi-target-decision', revision: 2 },
    };
    const token = { decisionId: 'multi-target-decision', revision: 2 };

    expect(clearAbilityTargets(G, token)).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([]);
    expect(G.activeResolution.lineMoveOutcomes).toEqual([]);
    expect(G.activeResolution.resolutionDecision).toEqual({
      decisionId: 'multi-target-decision',
      revision: 3,
    });

    const before = structuredClone(G);
    expect(clearAbilityTargets(G, token)).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
  });

  it('drops a line outcome when its selected source is toggled off', () => {
    const source = createTestCard({ gameCardId: 'line-source', type: 'character' });
    G.stage = 'pickAbilityTarget';
    G.playerField.frontLine = [source];
    G.activeResolution = {
      sourceCardId: 'ability-source',
      playerId: '0',
      actionIndex: 0,
      ability: {
        id: 'line-move',
        timing: 'onPlayed',
        actions: [{ type: 'lineMove', target: 'choice', mode: 'moveOrSwap' }],
      },
      validTargets: [source.gameCardId],
      targets: [source.gameCardId],
      lineMoveOutcomes: [{ sourceId: source.gameCardId, kind: 'move' }],
      resolutionDecision: { decisionId: 'line-move-decision', revision: 1 },
    };

    expect(
      selectAbilityTarget(G, source.gameCardId, {
        decisionId: 'line-move-decision',
        revision: 1,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([]);
    expect(G.activeResolution.lineMoveOutcomes).toEqual([]);
  });

  it('should enforce uniqueProperty restriction', () => {
    const card1 = createTestCard({ gameCardId: 'c1', type: 'character' });
    const card2 = createTestCard({ gameCardId: 'c2', type: 'character' }); // Same type
    G.playerField.frontLine[0] = card1;
    G.playerField.frontLine[1] = card2;

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: {
              maxSelection: 2,
              uniqueProperty: 'type',
            },
          },
        ],
      },
      targets: ['c1'], // Already picked a character
    };

    const result = selectAbilityTarget(G, 'c2');
    expect(result).toBe(INVALID_MOVE);
    expect(G.activeResolution!.targets).toHaveLength(1);
  });

  it('should allow different types when uniqueProperty is type', () => {
    const card1 = createTestCard({ gameCardId: 'c1', type: 'character' });
    const card2 = createTestCard({ gameCardId: 'e1', type: 'event' }); // Different type
    G.playerField.frontLine[0] = card1;
    G.playerField.hand.push(card2);

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            restrictions: {
              maxSelection: 2,
              uniqueProperty: 'type',
            },
          },
        ],
      },
      targets: ['c1'],
    };

    const result = selectAbilityTarget(G, 'e1');
    expect(result).not.toBe(INVALID_MOVE);
    expect(G.activeResolution!.targets).toContain('e1');
    expect(G.activeResolution!.targets).toHaveLength(2);
  });

  it('should allow selecting a cost target from validTargets while paying cost', () => {
    const handCard = createTestCard({ gameCardId: 'hand-1', type: 'character' });
    G.playerField.hand.push(handCard);

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHECKING_COST',
      actionIndex: 0,
      isPayingCost: true,
      validTargets: ['hand-1'],
      ability: {
        id: 'test-ability',
        timing: 'onAttack',
        description: 'test',
        actions: [
          {
            type: 'playCard',
            target: 'choice',
            restrictions: {
              name: 'Pilot One',
            },
          },
        ],
      },
      targets: [],
    };

    const result = selectAbilityTarget(G, 'hand-1');
    expect(result).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['hand-1']);
  });

  it('should reject a cost target that is not in validTargets while paying cost', () => {
    const handCard = createTestCard({ gameCardId: 'hand-1', type: 'character' });
    G.playerField.hand.push(handCard);

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHECKING_COST',
      actionIndex: 0,
      isPayingCost: true,
      validTargets: ['hand-2'],
      ability: {
        id: 'test-ability',
        timing: 'onAttack',
        description: 'test',
        actions: [
          {
            type: 'playCard',
            target: 'choice',
            restrictions: {
              name: 'Pilot One',
            },
          },
        ],
      },
      targets: [],
    };

    const result = selectAbilityTarget(G, 'hand-1');
    expect(result).toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([]);
  });

  it('should allow selecting multiple cost targets up to sidelineCount', () => {
    const handCard1 = createTestCard({ gameCardId: 'hand-1', type: 'character' });
    const handCard2 = createTestCard({ gameCardId: 'hand-2', type: 'character' });
    G.playerField.hand.push(handCard1, handCard2);

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHECKING_COST',
      actionIndex: 0,
      isPayingCost: true,
      validTargets: ['hand-1', 'hand-2'],
      ability: {
        id: 'test-ability',
        timing: 'activateMain',
        description: 'test',
        cost: {
          placeFromHandToSideline: true,
          sidelineCount: 2,
        },
        actions: [],
      },
      targets: [],
    };

    expect(selectAbilityTarget(G, 'hand-1')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'hand-2')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['hand-1', 'hand-2']);
  });

  it('uses the object sideline-removal count as the cost selection limit', () => {
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHECKING_COST',
      actionIndex: 0,
      isPayingCost: true,
      validTargets: ['s1', 's2', 's3'],
      ability: {
        id: 'test-removal-cost',
        timing: 'activateMain',
        description: 'test',
        cost: { removeFromSidelineToRemoval: { count: 2 } },
        actions: [],
      },
      targets: [],
    };

    expect(selectAbilityTarget(G, 's1')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 's2')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 's3')).toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['s1', 's2']);
  });

  it('should advance ordered restTarget cost groups and exclude prior selections', () => {
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'source', restForDuration: 0 }),
      createTestCard({ gameCardId: 'fixtureDV-1', name: 'SampleEJ', restForDuration: 0 }),
      createTestCard({ gameCardId: 'bomb-1', name: 'Bomb', restForDuration: 0 }),
    ];

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHECKING_COST',
      actionIndex: 0,
      isPayingCost: true,
      validTargets: ['fixtureDV-1'],
      costTargetGroupIndex: 0,
      costTargetGroupLabel: 'SampleEJ',
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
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
      targets: [],
    };

    expect(selectAbilityTarget(G, 'fixtureDV-1')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['fixtureDV-1']);
    expect(G.activeResolution.validTargets).toEqual(['bomb-1']);
    expect(G.activeResolution.costTargetGroupIndex).toBe(1);
    expect(G.activeResolution.costTargetGroupLabel).toBe('Bomb');

    expect(selectAbilityTarget(G, 'fixtureDV-1')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual([]);
    expect(G.activeResolution.validTargets).toEqual(['fixtureDV-1']);
    expect(G.activeResolution.costTargetGroupIndex).toBe(0);
  });

  it('should default to a max selection count of 1 for interactive actions with no explicit limit', () => {
    const card1 = createTestCard({ gameCardId: 'c1', type: 'character' });
    const card2 = createTestCard({ gameCardId: 'c2', type: 'character' });
    G.playerField.frontLine[0] = card1;
    G.playerField.frontLine[1] = card2;

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onTrigger',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'opponentChoice',
            restrictions: {
              type: 'character',
            },
          },
        ],
      },
      targets: [],
    };

    // Selecting first target should succeed
    expect(selectAbilityTarget(G, 'c1')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['c1']);

    // Selecting second target should replace the first one (since max limit is 1)
    expect(selectAbilityTarget(G, 'c2')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution.targets).toEqual(['c2']);
  });

  it('should enforce targetGroups in selection order', () => {
    const frontOne = createTestCard({ gameCardId: 'front-1', type: 'character' });
    const frontTwo = createTestCard({ gameCardId: 'front-2', type: 'character' });
    const energyOne = createTestCard({ gameCardId: 'energy-1', type: 'character' });
    G.playerField.frontLine[0] = frontOne;
    G.playerField.frontLine[1] = frontTwo;
    G.playerField.energyLine[0] = energyOne;

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'activateMain',
        description: 'test',
        actions: [
          {
            type: 'swap',
            target: 'choice',
            targetGroups: [
              {
                count: 1,
                restrictions: {
                  type: 'character',
                  zones: ['frontLine'],
                },
              },
              {
                count: 1,
                restrictions: {
                  type: 'character',
                  zones: ['energyLine'],
                },
              },
            ],
          },
        ],
      },
      targets: [],
    };

    expect(selectAbilityTarget(G, 'front-1')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'front-2')).toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'energy-1')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['front-1', 'energy-1']);
  });

  it('should allow unordered optional targetGroups and enforce each group max', () => {
    G.playerField.frontLine = [
      createTestCard({ gameCardId: 'fixtureAA-1', name: 'SampleAA', type: 'character' }),
      createTestCard({ gameCardId: 'fixtureAA-2', name: 'SampleAA', type: 'character' }),
      createTestCard({ gameCardId: 'fixtureEF-1', name: 'SampleEW', type: 'character' }),
      createTestCard({ gameCardId: 'fixtureBR-1', name: 'SampleCD', type: 'character' }),
    ];

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            targetGroups: [
              { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['frontLine'] } },
              { minCount: 0, maxCount: 1, restrictions: { name: 'SampleEW', zones: ['frontLine'] } },
              { minCount: 0, maxCount: 1, restrictions: { name: 'SampleCD', zones: ['frontLine'] } },
            ],
          },
        ],
      },
      targets: [],
    };

    expect(selectAbilityTarget(G, 'fixtureEF-1')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'fixtureAA-1')).not.toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'fixtureAA-2')).toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'fixtureBR-1')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['fixtureEF-1', 'fixtureAA-1', 'fixtureBR-1']);
  });

  it('should reject a shared-current-BP target that does not match the existing selection', () => {
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'low-1000', type: 'character', power: 1000 }),
      createTestCard({ gameCardId: 'low-2000', type: 'character', power: 2000 }),
      createTestCard({ gameCardId: 'matching-1000', type: 'character', power: 1000 }),
    ];

    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        description: 'test',
        actions: [
          {
            type: 'sideline',
            target: 'opponentChoice',
            count: 2,
            restrictions: {
              zones: ['frontLine'],
              targetField: 'opponent',
              type: 'character',
              bpMax: 2000,
            },
            selectionRelation: { type: 'sharedAttribute', attribute: 'currentBp' },
          },
        ],
      },
      targets: ['low-1000'],
      validTargets: ['low-1000', 'low-2000', 'matching-1000'],
    };

    expect(selectAbilityTarget(G, 'low-2000')).toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, 'matching-1000')).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.targets).toEqual(['low-1000', 'matching-1000']);
  });
});

describe('abilityInputHandlers - decision tokens', () => {
  it('does not treat replacement provenance as an authoritative target token', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    const target = createTestCard({ gameCardId: 'replacement-target', type: 'character' });
    G.playerField.frontLine = [target];
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'replacement-target-ability',
        timing: 'onPlayed',
        description: 'Select a target.',
        actions: [{ type: 'sideline', target: 'choice', restrictions: { type: 'character' } }],
      },
      validTargets: [target.gameCardId],
      targets: [],
      replacementProvenance: {
        family: 'triggerSubstitution',
        decisionId: 'replacement-decision',
        revision: 2,
        ownerId: '0',
        equivalenceGroupId: 'replacement-group',
        selectedChoiceId: 'replacement-choice',
      },
    };

    expect(selectAbilityTarget(G, target.gameCardId)).toBe(INVALID_MOVE);
    const token = getActiveResolutionDecisionToken(G.activeResolution, 'pickAbilityTarget');
    expect(token).toBeUndefined();
    expect(selectAbilityTarget(G, target.gameCardId, token)).toBe(INVALID_MOVE);
  });

  it('rejects stale and missing pre-play target callbacks without mutation', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    const target = createTestCard({ gameCardId: 'pre-play-target', type: 'character' });
    G.playerField.frontLine = [target];
    G.pendingPrePlayEvent = {
      cardId: 'event',
      playerId: '0',
      targetZone: 'frontLine',
      sourceZone: 'hand',
      kind: 'targetSelection',
    };
    G.activeResolution = {
      sourceCardId: 'event',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'pre-play',
        timing: 'onPlayed',
        actions: [{ type: 'sideline', target: 'choice' }],
      },
      validTargets: [target.gameCardId],
      targets: [],
      resolutionDecision: { decisionId: 'pre-play-decision-b', revision: 0 },
    };
    const before = structuredClone(G);
    expect(
      selectAbilityTarget(G, target.gameCardId, {
        decisionId: 'pre-play-decision-a',
        revision: 0,
      }),
    ).toBe(INVALID_MOVE);
    expect(G).toEqual(before);
    G.activeResolution.resolutionDecision = undefined;
    const missingBefore = structuredClone(G);
    expect(selectAbilityTarget(G, target.gameCardId)).toBe(INVALID_MOVE);
    expect(G).toEqual(missingBefore);
  });

  it('rejects a retained target callback after the decision revision advances', () => {
    const G = createTestGameState({ stage: 'pickAbilityTarget' });
    const firstTarget = createTestCard({ gameCardId: 'first-target', type: 'character' });
    const secondTarget = createTestCard({ gameCardId: 'second-target', type: 'character' });
    G.playerField.frontLine = [firstTarget, secondTarget];
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'ITERATING_ACTIONS',
      actionIndex: 0,
      ability: {
        id: 'revision-bound-target-choice',
        timing: 'onPlayed',
        description: 'Select a target.',
        actions: [{ type: 'sideline', target: 'choice', restrictions: { type: 'character' } }],
      },
      validTargets: [firstTarget.gameCardId, secondTarget.gameCardId],
      targets: [],
      resolutionDecision: { decisionId: 'target-decision', revision: 3 },
    };

    const firstDecision = getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '')!;
    expect(selectAbilityTarget(G, firstTarget.gameCardId, firstDecision)).not.toBe(INVALID_MOVE);
    const secondDecision = getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '')!;
    expect(secondDecision).toEqual({ decisionId: 'target-decision', revision: 4 });

    expect(selectAbilityTarget(G, secondTarget.gameCardId, firstDecision)).toBe(INVALID_MOVE);
    expect(selectAbilityTarget(G, secondTarget.gameCardId, secondDecision)).not.toBe(INVALID_MOVE);
  });

  it('accepts every authoritative choice when equivalence metadata is malformed', () => {
    const G = createTestGameState({ stage: 'pickAbilityChoice' });
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
      actionIndex: 0,
      ability: {
        id: 'malformed-inline-choice',
        timing: 'onTrigger',
        description: 'Choose a replacement.',
        actions: [],
        choices: [
          { id: 'canonical', description: 'Canonical', actions: [] },
          { id: 'modal-only', description: 'Modal choice', actions: [] },
        ],
      },
      choices: [
        { id: 'canonical', description: 'Canonical' },
        { id: 'modal-only', description: 'Modal choice' },
      ],
      triggerSubstitutionDecision: {
        family: 'triggerSubstitution',
        decisionId: 'malformed-inline-decision',
        revision: 0,
        ownerId: '0',
        orderedChoiceIds: ['canonical', 'modal-only'],
        equivalenceGroups: [
          {
            equivalenceGroupId: 'incomplete-group',
            choiceIds: ['canonical'],
          },
        ],
      },
    };

    expect(
      selectAbilityChoice(G, 'modal-only', {
        decisionId: 'malformed-inline-decision',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.selectedChoiceId).toBe('modal-only');
  });

  it('preserves substitution provenance independently of source visibility', () => {
    const G = createTestGameState({ stage: 'pickAbilityChoice' });
    G.activeResolution = {
      sourceCardId: 'missing-source',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
      actionIndex: 0,
      ability: {
        id: 'source-unavailable-inline-choice',
        timing: 'onTrigger',
        description: 'Choose a replacement.',
        actions: [],
        choices: [
          { id: 'canonical', description: 'Canonical', actions: [] },
          { id: 'modal-only', description: 'Modal choice', actions: [] },
        ],
      },
      choices: [
        { id: 'canonical', description: 'Canonical' },
        { id: 'modal-only', description: 'Modal choice' },
      ],
      triggerSubstitutionDecision: {
        family: 'triggerSubstitution',
        decisionId: 'source-unavailable-inline-decision',
        revision: 0,
        ownerId: '0',
        orderedChoiceIds: ['canonical', 'modal-only'],
        equivalenceGroups: [
          {
            equivalenceGroupId: 'complete-group',
            choiceIds: ['canonical', 'modal-only'],
          },
        ],
      },
    };
    G.pendingAbilities = [
      {
        ability: G.activeResolution.ability!,
        sourceCardId: 'missing-source',
        playerId: '0',
      },
    ];

    expect(
      selectAbilityChoice(G, 'modal-only', {
        decisionId: 'source-unavailable-inline-decision',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.replacementProvenance).toMatchObject({
      selectedChoiceId: 'modal-only',
      equivalenceGroupId: 'complete-group',
    });
    expect(G.pendingAbilities[0]?.replacementProvenance).toEqual(
      G.activeResolution?.replacementProvenance,
    );
  });

  it('keeps provenance rule-neutral when the submitting stage owner differs', () => {
    const G = createTestGameState({ stage: 'pickAbilityChoice' });
    G.playerField.frontLine = [createTestCard({ gameCardId: 'source', type: 'character' })];
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
      actionIndex: 0,
      ability: {
        id: 'stage-owner-mismatch',
        timing: 'onTrigger',
        description: 'Choose a replacement.',
        actions: [],
        choices: [
          { id: 'canonical', description: 'Canonical', actions: [] },
          { id: 'modal-only', description: 'Modal choice', actions: [] },
        ],
      },
      choices: [
        { id: 'canonical', description: 'Canonical' },
        { id: 'modal-only', description: 'Modal choice' },
      ],
      triggerSubstitutionDecision: {
        family: 'triggerSubstitution',
        decisionId: 'stage-owner-mismatch-decision',
        revision: 0,
        ownerId: '0',
        orderedChoiceIds: ['canonical', 'modal-only'],
        equivalenceGroups: [
          {
            equivalenceGroupId: 'complete-group',
            choiceIds: ['canonical', 'modal-only'],
          },
        ],
      },
    };

    expect(
      selectAbilityChoice(G, 'modal-only', {
        decisionId: 'stage-owner-mismatch-decision',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.replacementProvenance).toMatchObject({
      selectedChoiceId: 'modal-only',
      equivalenceGroupId: 'complete-group',
    });
  });

  it('keeps provenance rule-neutral when its source is concealed in a deck', () => {
    const G = createTestGameState({ stage: 'pickAbilityChoice' });
    G.playerField.deck = [
      createTestCard({ gameCardId: 'concealed-source', type: 'character', visibility: 'private' }),
    ];
    G.activeResolution = {
      sourceCardId: 'concealed-source',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
      actionIndex: 0,
      ability: {
        id: 'concealed-source-choice',
        timing: 'onTrigger',
        description: 'Choose a replacement.',
        actions: [],
        choices: [
          { id: 'canonical', description: 'Canonical', actions: [] },
          { id: 'modal-only', description: 'Modal choice', actions: [] },
        ],
      },
      choices: [
        { id: 'canonical', description: 'Canonical' },
        { id: 'modal-only', description: 'Modal choice' },
      ],
      triggerSubstitutionDecision: {
        family: 'triggerSubstitution',
        decisionId: 'concealed-source-decision',
        revision: 0,
        ownerId: '0',
        orderedChoiceIds: ['canonical', 'modal-only'],
        equivalenceGroups: [
          {
            equivalenceGroupId: 'complete-group',
            choiceIds: ['canonical', 'modal-only'],
          },
        ],
      },
    };

    expect(
      selectAbilityChoice(G, 'modal-only', {
        decisionId: 'concealed-source-decision',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.replacementProvenance).toMatchObject({
      selectedChoiceId: 'modal-only',
      equivalenceGroupId: 'complete-group',
    });
  });

  it('does not create replacement provenance for a canonical choice from a malformed declaration', () => {
    const G = createTestGameState({ stage: 'pickAbilityChoice' });
    G.activeResolution = {
      sourceCardId: 'source',
      playerId: '0',
      phase: 'CHOOSING_BRANCH',
      actionIndex: 0,
      ability: {
        id: 'malformed-inline-provenance',
        timing: 'onTrigger',
        description: 'Choose a replacement.',
        actions: [],
        choices: [
          { id: 'canonical', description: 'Canonical', actions: [] },
          { id: 'equivalent', description: 'Equivalent', actions: [] },
        ],
      },
      choices: [
        { id: 'canonical', description: 'Canonical' },
        { id: 'equivalent', description: 'Equivalent' },
      ],
      triggerSubstitutionDecision: {
        family: 'triggerSubstitution',
        decisionId: 'malformed-inline-provenance-decision',
        revision: 0,
        ownerId: '0',
        orderedChoiceIds: ['canonical', 'equivalent'],
        equivalenceGroups: [
          {
            equivalenceGroupId: 'complete-group',
            choiceIds: ['canonical', 'equivalent'],
          },
          {
            equivalenceGroupId: 'duplicate-member-group',
            choiceIds: ['equivalent'],
          },
        ],
      },
    };

    expect(
      selectAbilityChoice(G, 'canonical', {
        decisionId: 'malformed-inline-provenance-decision',
        revision: 0,
      }),
    ).not.toBe(INVALID_MOVE);
    expect(G.activeResolution?.replacementProvenance).toBeUndefined();
  });

  it('keeps nested children and later selected branch costs in choose-two continuation', () => {
    const ability = createTestAbility({
      id: 'nested-choose-two',
      choices: [
        {
          id: 'first',
          description: 'First branch',
          actions: [],
          namedOPTsToMark: ['first-opt'],
          choices: [
            { id: 'first-child', description: 'First child', actions: [] },
            { id: 'other-child', description: 'Other child', actions: [] },
          ],
        },
        {
          id: 'second',
          description: 'Second branch',
          actions: [],
          cost: { ap: 1 },
          namedOPTsToMark: ['second-opt'],
        },
      ],
    });
    const G = createTestGameState({
      stage: 'pickAbilityChoice',
      pendingAbilities: [{ ability, sourceCardId: 'source', playerId: '0' }],
      activeResolution: {
        ability,
        sourceCardId: 'source',
        playerId: '0',
        phase: 'CHOOSING_BRANCH',
        choices: [
          { id: 'first', description: 'First branch' },
          { id: 'second', description: 'Second branch' },
        ],
        choiceSelectionMode: 'chooseTwo',
        choiceSelectionLimit: 2,
      },
    });

    expect(selectAbilityChoice(G, 'first')).not.toBe(INVALID_MOVE);
    expect(selectAbilityChoice(G, 'second')).not.toBe(INVALID_MOVE);

    const root = G.activeResolution!.ability!.choices![0];
    expect(root.id).toBe('first-child');
    expect(root.choices![0]).toEqual(expect.objectContaining({ id: 'second', cost: { ap: 1 } }));
    expect(G.activeResolution!.ability!.choices![1]!.choices![0]).toEqual(
      expect.objectContaining({ id: 'second', cost: { ap: 1 } }),
    );
  });
});

it('advances an optional fallback only before the first branch has committed', () => {
  const ability = createTestAbility({
    timing: 'onPlayed',
    optional: true,
    actions: [{ type: 'draw', count: 1 }],
    optionalFallback: { description: 'Fallback', actions: [{ type: 'draw', count: 2 }] },
  });
  const pending = { ability, sourceCardId: 'source', playerId: '0' };
  const G = createTestGameState({
    pendingAbilities: [pending],
    activeResolution: {
      ability,
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source',
    },
  });

  expect(skipPendingAbility(G)).toBe(INVALID_MOVE);
  G.activeResolution!.phase = 'AWAITING_OPTIONAL_CONFIRM';
  expect(skipPendingAbility(G)).toEqual({ skipped: true });
  expect(G.pendingAbilities).toHaveLength(1);
  expect(G.pendingAbilities[0].ability.actions).toEqual([{ type: 'draw', count: 2 }]);
  expect(G.pendingAbilities[0].ability.optionalFallback).toBeUndefined();
  expect(G.activeResolution).toBeUndefined();
});
