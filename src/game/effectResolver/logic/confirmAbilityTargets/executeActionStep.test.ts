import { describe, it, expect, vi } from 'vitest';
import { executeActionStep, setActionTargets } from './executeActionStep';
import {
  createTestGameState,
  createTestAbility,
  createTestCard,
  createTestEffectAction,
  createTestField,
} from '../../../test/factories';

// Mock executeActions
vi.mock('../../execute', () => ({
  executeActions: vi.fn((_G, _actions, _sourceId, _playerId, count) => count + 1),
}));

import { executeActions } from '../../execute';

describe('executeActionStep', () => {
  it('rejects a switch-state selection that became protected before confirmation without mutation', () => {
    const action = createTestEffectAction({
      type: 'switchState',
      target: 'opponentChoice',
      state: 'resting',
      restrictions: { zones: ['frontLine'], minSelection: 1, maxSelection: 1 },
    });
    const ability = createTestAbility({ actions: [action] });
    const source = createTestCard({ gameCardId: 'source-1', type: 'character' });
    const target = createTestCard({
      gameCardId: 'target-1',
      type: 'character',
      abilities: [
        createTestAbility({
          id: 'rest-protection',
          timing: 'continuous',
          passive: true,
          actions: [],
          protection: [
            {
              sources: ['ability'],
              actions: ['switchState'],
              targetState: 'resting',
              sourceOwner: 'opponent',
              enforcement: { mode: 'block' },
            },
          ],
        }),
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({ frontLine: [source] }),
      playerTwoField: createTestField({ frontLine: [target] }),
      activeResolution: { ability, targets: ['target-1'], actionIndex: 0 },
      pendingAbilities: [{ ability, sourceCardId: 'source-1', playerId: '0' }],
    });
    const before = {
      actionIndex: G.activeResolution?.actionIndex,
      targets: G.activeResolution?.targets,
      targetHistory: G.activeResolution?.targetHistory,
    };

    const result = executeActionStep(G, G.pendingAbilities[0]);

    expect(result.status).toBe('INVALID');
    expect(executeActions).not.toHaveBeenCalled();
    expect(G.activeResolution?.actionIndex).toBe(before.actionIndex);
    expect(G.activeResolution?.targets).toEqual(before.targets);
    expect(G.activeResolution?.targetHistory).toEqual(before.targetHistory);
  });

  it('should return INVALID if targets are less than minSelection', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [
            createTestEffectAction({
              type: 'sideline',
              target: 'choice',
              restrictions: { minSelection: 2 },
            }),
          ],
        }),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [
              createTestEffectAction({
                type: 'sideline',
                target: 'choice',
                restrictions: { minSelection: 2 },
              }),
            ],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const result = executeActionStep(G, pending);
    expect(result.status).toBe('INVALID');
  });

  it('should return INVALID if empty targets confirmed for special trigger', () => {
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          timing: 'onTrigger',
          triggerType: 'special',
          actions: [
            createTestEffectAction({
              type: 'sideline',
              target: 'opponentChoice',
              restrictions: { zones: ['frontLine'], maxSelection: 1 },
            }),
          ],
        }),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            timing: 'onTrigger',
            triggerType: 'special',
            actions: [
              createTestEffectAction({
                type: 'sideline',
                target: 'opponentChoice',
                restrictions: { zones: ['frontLine'], maxSelection: 1 },
              }),
            ],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const result = executeActionStep(G, pending);
    expect(result.status).toBe('INVALID');
  });

  it('should require legacy counted hand selections while allowing exactly the count', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      count: 1,
      restrictions: { zones: ['hand'] },
    });
    const pending = {
      ability: createTestAbility({ actions: [action] }),
      sourceCardId: 'source-1',
      playerId: '0',
    };
    const emptySelection = createTestGameState({
      activeResolution: {
        ability: pending.ability,
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [pending],
    });

    expect(executeActionStep(emptySelection, emptySelection.pendingAbilities[0]).status).toBe(
      'INVALID',
    );

    const exactSelection = createTestGameState({
      activeResolution: {
        ability: pending.ability,
        targets: ['hand-card'],
        actionIndex: 0,
      },
      pendingAbilities: [pending],
    });

    expect(executeActionStep(exactSelection, exactSelection.pendingAbilities[0]).status).toBe(
      'CONTINUE',
    );
  });

  it('should preserve explicit optional hand selections and the count maximum', () => {
    const optionalAction = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      count: 1,
      restrictions: { zones: ['hand'], minSelection: 0 },
    });
    const optionalSelection = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ actions: [optionalAction] }),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [optionalAction] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(executeActionStep(optionalSelection, optionalSelection.pendingAbilities[0]).status).toBe(
      'CONTINUE',
    );

    const excessiveSelection = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ actions: [optionalAction] }),
        targets: ['hand-card-1', 'hand-card-2'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [optionalAction] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(
      executeActionStep(excessiveSelection, excessiveSelection.pendingAbilities[0]).status,
    ).toBe('INVALID');
  });

  it('uses the current dynamic count when validating a confirmed selection', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      count: 1,
      dynamicCount: {
        baseValue: 1,
        perCount: 1,
        source: 'fieldCount',
        restrictions: { name: 'Counted' },
      },
    });
    const ability = createTestAbility({ actions: [action] });
    const pending = { ability, sourceCardId: 'source-1', playerId: '0' };
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'counted', name: 'Counted' })],
      }),
      activeResolution: { ability, targets: ['target-1', 'target-2'], actionIndex: 0 },
      pendingAbilities: [pending],
    });

    // The raw count is one, but the live field count raises the effective
    // maximum to two.  A stale/raw-count validator would reject this.
    expect(executeActionStep(G, pending).status).toBe('CONTINUE');
  });

  it('rejects a stale selection above the current dynamic count', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      count: 1,
      dynamicCount: {
        baseValue: 1,
        perCount: 1,
        source: 'fieldCount',
        restrictions: { name: 'Counted' },
      },
    });
    const ability = createTestAbility({ actions: [action] });
    const pending = { ability, sourceCardId: 'source-1', playerId: '0' };
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'counted', name: 'Counted' })],
      }),
      activeResolution: {
        ability,
        targets: ['target-1', 'target-2', 'target-3'],
        actionIndex: 0,
      },
      pendingAbilities: [pending],
    });

    expect(executeActionStep(G, pending).status).toBe('INVALID');
  });

  it('does not treat modifyBP dynamic magnitude as a selection count', () => {
    const action = createTestEffectAction({
      type: 'modifyBP',
      target: 'opponentChoice',
      dynamicCount: {
        source: 'fieldCount',
        baseValue: 0,
        perCount: -1000,
        restrictions: { name: 'Counted' },
      },
      restrictions: { zones: ['frontLine'] },
    });
    const ability = createTestAbility({ actions: [action] });
    const pending = { ability, sourceCardId: 'source-1', playerId: '0' };
    const G = createTestGameState({
      activeResolution: { ability, targets: ['target-1'], actionIndex: 0 },
      pendingAbilities: [pending],
    });

    expect(executeActionStep(G, pending).status).toBe('CONTINUE');
  });

  it('should allow an optional non-sideline hand selection without an explicit minimum', () => {
    const action = createTestEffectAction({
      type: 'searchZone',
      target: 'choice',
      count: 1,
      destinationZone: 'removal',
      restrictions: { zones: ['hand'] },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    expect(executeActionStep(G, G.pendingAbilities[0]).status).toBe('CONTINUE');
  });

  it('should return INVALID if target count is not explicitly allowed', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      restrictions: { minSelection: 0, maxSelection: 2, allowedSelectionCounts: [0, 2] },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should execute if target count is explicitly allowed', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'opponentDecision',
      restrictions: { minSelection: 0, maxSelection: 2, allowedSelectionCounts: [0, 2] },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['target-1', 'target-2'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('CONTINUE');
  });

  it('should execute if zero targets are explicitly allowed', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'opponentDecision',
      restrictions: { minSelection: 0, maxSelection: 2, allowedSelectionCounts: [0, 2] },
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('CONTINUE');
  });

  it('should execute action and increment actionIndex', () => {
    const action = createTestEffectAction({ type: 'sideline', target: 'choice' });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['target-1'],
        actionIndex: 0,
        lastActionResultCount: 5,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const result = executeActionStep(G, pending);
    if (result.status !== 'CONTINUE') {
      expect.fail('Expected status to be CONTINUE');
    }

    expect(result.status).toBe('CONTINUE');
    expect(result.initialCount).toBe(6); // 5 + 1 from mock
    expect(G.activeResolution?.actionIndex).toBe(1);
    expect(executeActions).toHaveBeenCalled();
  });

  it('should require all targetGroups before executing an action', () => {
    const action = createTestEffectAction({
      type: 'swap',
      target: 'choice',
      targetGroups: [
        { count: 1, restrictions: { zones: ['frontLine'] } },
        { count: 1, restrictions: { zones: ['energyLine'] } },
      ],
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['front-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
    expect(executeActions).not.toHaveBeenCalledWith(
      expect.anything(),
      [expect.objectContaining({ chosenTargets: ['front-1'] })],
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  it('should reject targetGroups selected in the wrong group order', () => {
    const action = createTestEffectAction({
      type: 'forceBlockPair',
      target: 'choice',
      targetGroups: [
        { count: 1, restrictions: { cardId: 'blocker-1' } },
        { count: 1, restrictions: { cardId: 'attacker-1' } },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'attacker-1' }),
          createTestCard({ gameCardId: 'blocker-1' }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['attacker-1', 'blocker-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should validate later targetGroups against earlier confirmed group targets', () => {
    const action = createTestEffectAction({
      type: 'forceBlockPair',
      target: 'choice',
      targetGroups: [
        { count: 1, restrictions: { zones: ['frontLine'] } },
        { count: 1, restrictions: { zones: ['frontLine'], uniqueProperty: 'type' } },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'first-character', type: 'character' }),
          createTestCard({ gameCardId: 'second-character', type: 'character' }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['first-character', 'second-character'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should confirm zero selections for all-optional targetGroups', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      targetGroups: [
        { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['frontLine'] } },
        { minCount: 0, maxCount: 1, restrictions: { name: 'SampleEW', zones: ['frontLine'] } },
      ],
    });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: [],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('CONTINUE');
  });

  it('should use non-greedy assignment for overlapping optional targetGroups', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      targetGroups: [
        { minCount: 0, maxCount: 1, restrictions: { type: 'character', zones: ['frontLine'] } },
        { minCount: 0, maxCount: 1, restrictions: { name: 'Alpha', zones: ['frontLine'] } },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'alpha', name: 'Alpha', type: 'character' }),
          createTestCard({ gameCardId: 'agent b', name: 'Agent B', type: 'character' }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: ['alpha', 'agent b'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('CONTINUE');
  });

  it('should reject duplicate selected ids for optional targetGroups', () => {
    const action = createTestEffectAction({
      type: 'sideline',
      target: 'choice',
      targetGroups: [
        { minCount: 0, maxCount: 1, restrictions: { name: 'SampleAA', zones: ['frontLine'] } },
      ],
    });
    const G = createTestGameState({
      playerField: createTestField({
        frontLine: [createTestCard({ gameCardId: 'fixtureAA', name: 'SampleAA', type: 'character' })],
      }),
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: ['fixtureAA', 'fixtureAA'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should reject shared-current-BP selections that mismatch at confirmation', () => {
    const action = createTestEffectAction({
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
    });
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'low-1000', type: 'character', power: 1000 }),
          createTestCard({ gameCardId: 'low-2000', type: 'character', power: 2000 }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: ['low-1000', 'low-2000'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should reject shared-current-BP selections whose matching BP is above bpMax', () => {
    const action = createTestEffectAction({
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
    });
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({ gameCardId: 'high-a', type: 'character', power: 3000 }),
          createTestCard({ gameCardId: 'high-b', type: 'character', power: 3000 }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: ['high-a', 'high-b'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('INVALID');
  });

  it('should accept shared-current-BP selections that are individually legal', () => {
    const action = createTestEffectAction({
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
    });
    const G = createTestGameState({
      playerTwoField: createTestField({
        frontLine: [
          createTestCard({
            gameCardId: 'base-3000-current-2000-a',
            type: 'character',
            power: 3000,
            tempBP: -1000,
          }),
          createTestCard({
            gameCardId: 'base-3000-current-2000-b',
            type: 'character',
            power: 3000,
            tempBP: -1000,
          }),
        ],
      }),
      activeResolution: {
        ability: createTestAbility({ actions: [action] }),
        targets: ['base-3000-current-2000-a', 'base-3000-current-2000-b'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({ actions: [action] }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });

    const result = executeActionStep(G, G.pendingAbilities[0]);
    expect(result.status).toBe('CONTINUE');
  });

  it('should preserve playerId from nested waiting interruptions', () => {
    vi.mocked(executeActions).mockReturnValueOnce({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });

    const action = createTestEffectAction({ type: 'sideline', target: 'choice' });
    const G = createTestGameState({
      activeResolution: {
        ability: createTestAbility({
          actions: [action],
        }),
        targets: ['target-1'],
        actionIndex: 0,
      },
      pendingAbilities: [
        {
          ability: createTestAbility({
            actions: [action],
          }),
          sourceCardId: 'source-1',
          playerId: '0',
        },
      ],
    });
    const pending = G.pendingAbilities[0];
    const result = executeActionStep(G, pending);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '1',
    });
  });
});

describe('setActionTargets', () => {
  it('should assign chosenTargets for "choice" target', () => {
    const action = createTestEffectAction({ type: 'sideline', target: 'choice' });
    const targets = ['t1', 't2'];
    setActionTargets(action, targets);
    expect(action.chosenTargets).toEqual(targets);
  });

  it('should NOT assign chosenTargets for "self" target', () => {
    const action = createTestEffectAction({ type: 'sideline', target: 'self' });
    const targets = ['t1', 't2'];
    setActionTargets(action, targets);
    expect(action.chosenTargets).toBeUndefined();
  });

  it('should assign chosenTargets for "raid" type', () => {
    const action = createTestEffectAction({ type: 'raid', target: 'choice' });
    const targets = ['t1'];
    setActionTargets(action, targets);
    expect(action.chosenTargets).toEqual(targets);
  });

  it.each(['reveal', 'forceBlockPair'] as const)(
    'should assign chosenTargets for "%s" type',
    (type) => {
      const action =
        type === 'reveal'
          ? createTestEffectAction({
              type,
              sourceZone: 'under',
              target: 'choice',
              parentRestrictions: {},
            })
          : createTestEffectAction({ type, targetGroups: [] });
      const targets = ['t1', 't2'];
      setActionTargets(action, targets);
      expect(action.chosenTargets).toEqual(targets);
    },
  );
});
