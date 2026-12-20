import {
  AbilityCost,
  getActiveResolutionDecisionToken,
  INVALID_MOVE,
  PendingAbility,
} from '@core-types';
import { describe, it, expect, vi } from 'vitest';
import { handleChooseBranch } from './chooseBranch';
import { selectAbilityChoice } from '../../abilityMoves/abilityInputHandlers';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import * as queries from '../../../queries/conditions';
import * as payCostMutator from '../../../mutators/payCost';

vi.mock('./legacyChoiceSelectionOverrideAbilityHashes.json', () => ({
  default: ['2420303269d967ef1d8cf247461429c8c849f4ef60934cea3442de4798421bd4'],
}));

describe('handleChooseBranch', () => {
  it.each(['accept', 'decline', 'expired', 'unlisted'] as const)(
    'settles only the offered legacy conversion after a serialized %s decision',
    (outcome) => {
      const ability: PendingAbility['ability'] = {
        id: 'sample-legacy-onPlayed-choose-abilities-source',
        timing: 'onPlayed',
        description: '{Choose one} of the following:',
        actions: [],
        choices: [
          { id: 'draw', description: 'Draw', actions: [{ type: 'draw', count: 1 }] },
          {
            id: 'ready',
            description: 'Ready',
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      };
      const pending = { sourceCardId: 'source', playerId: '0', ability };
      const G = createTestGameState({
        stage: 'pickAbilityChoice',
        pendingAbilities: [pending],
        activeResolution: { phase: 'CHOOSING_BRANCH', sourceCardId: 'source', ability },
      });
      G.playerField.frontLine = [createTestCard({ gameCardId: 'source' })];
      const override = {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'first',
        duration: 'turn',
        useLimit: 1,
        optionalOnUse: true,
      } as const;
      G.fieldEffects = [
        { ...override, sourceCardId: 'spent', useLimit: 0 },
        override,
        { ...override, sourceCardId: 'second', id: 'second-offer', to: 'chooseTwo' as const },
        { ...override, playerId: '1', sourceCardId: 'opponent', id: 'opponent-offer' },
      ];

      handleChooseBranch(G, pending, '0', 0);
      const offeredId = G.activeResolution?.pendingChoiceConversionEffectId;
      expect(offeredId).toBeDefined();
      expect(G.fieldEffects[1]).toMatchObject({ id: offeredId, useLimit: 1 });
      const resumed: typeof G = JSON.parse(JSON.stringify(G));
      if (outcome === 'unlisted') {
        // Older sessions could issue this offer before eligibility flags existed.
        resumed.pendingAbilities[0].ability.id = 'pre-flag-ability';
        resumed.activeResolution!.ability!.id = 'pre-flag-ability';
      }
      if (outcome === 'expired') {
        resumed.fieldEffects = resumed.fieldEffects.filter(
          (effect) => !('id' in effect) || effect.id !== offeredId,
        );
      }
      const token = getActiveResolutionDecisionToken(
        resumed.activeResolution!,
        'pickAbilityChoice',
      );
      const choice =
        outcome === 'decline' ? 'decline-choice-conversion' : 'accept-choice-conversion';
      expect(selectAbilityChoice(resumed, choice, token)).not.toBe(INVALID_MOVE);
      handleChooseBranch(resumed, resumed.pendingAbilities[0], '0', 0);

      expect(resumed.activeResolution?.selectedChoiceId).toBe(
        outcome === 'accept' || outcome === 'unlisted' ? 'choose-all' : undefined,
      );
      expect(resumed.activeResolution?.pendingChoiceConversionEffectId).toBeUndefined();
      expect(resumed.fieldEffects.map((effect) => effect.sourceCardId)).toEqual(
        outcome === 'decline'
          ? ['spent', 'first', 'second', 'opponent']
          : ['spent', 'second', 'opponent'],
      );
      expect(selectAbilityChoice(resumed, choice, token)).toBe(INVALID_MOVE);
    },
  );

  it('tracks a limited branch separately for each source, even when automatically selected', () => {
    const G = createTestGameState();
    const ability: PendingAbility['ability'] = {
      id: 'shared-modal-definition',
      timing: 'onAttack',
      actions: [],
      choices: [
        {
          id: 'draw',
          description: 'Draw.',
          actions: [{ type: 'draw', count: 1 }],
          oncePerTurn: true,
        },
      ],
    };
    for (const [sourceCardId, expectedActions] of [
      ['first', 1],
      ['first', 0],
      ['second', 1],
    ] as const) {
      G.activeResolution = { phase: 'CHOOSING_BRANCH' };
      const pending: PendingAbility = { sourceCardId, playerId: '0', ability };
      G.pendingAbilities = [pending];
      handleChooseBranch(G, pending, '0', 0);
      expect(G.activeResolution.pendingActions ?? []).toHaveLength(expectedActions);
    }
  });

  it('preserves nested continuations and marks every named OPT for choose-all', () => {
    const G = createTestGameState({ activeResolution: { phase: 'CHOOSING_BRANCH' } });
    G.playerField.frontLine = [createTestCard({ gameCardId: 'source', color: 'purple' })];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'nested-choose-all',
        allowChoiceSelectionOverride: true,
        timing: 'onPlayed',
        description: 'Choose one of the following:',
        actions: [],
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
            namedOPTsToMark: ['second-opt'],
          },
        ],
      },
    };
    G.pendingAbilities = [pending];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'override',
        duration: 'turn',
        useLimit: 1,
        restrictions: {},
      },
    ];
    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution?.phase).toBe('CHOOSING_BRANCH');
    expect(pending.ability.choices).toMatchObject([
      {
        id: 'first-child',
        choices: [{ id: 'second' }],
      },
      {
        id: 'other-child',
        choices: [{ id: 'second' }],
      },
    ]);
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:first-opt']);

    // The first child remains an interactive choice; after it resolves, the
    // second already-selected branch continues automatically and marks its OPT.
    handleChooseBranch(G, pending, '0', 0);
    expect(G.activeResolution?.choices).toEqual([
      { id: 'first-child', description: 'First child' },
      { id: 'other-child', description: 'Other child' },
    ]);
    expect(G.activeResolution?.ability?.choices?.map((choice) => choice.id)).toEqual([
      'first-child',
      'other-child',
    ]);
    const decision = getActiveResolutionDecisionToken(G.activeResolution, 'pickAbilityChoice');
    expect(selectAbilityChoice(G, 'first-child', decision)).not.toBe(INVALID_MOVE);
    handleChooseBranch(G, pending, '0', 0);
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:first-opt', '0:second-opt']);
  });

  it('continues later choose-all branches when every earlier child is ineligible', () => {
    const G = createTestGameState({ activeResolution: { phase: 'CHOOSING_BRANCH' } });
    G.playerField.frontLine = [createTestCard({ gameCardId: 'source', color: 'purple' })];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'nested-choose-all-fallback',
        allowChoiceSelectionOverride: true,
        timing: 'onPlayed',
        description: 'Choose one of the following:',
        actions: [],
        choices: [
          {
            id: 'first',
            description: 'First branch',
            actions: [],
            choices: [
              {
                id: 'invalid-one',
                description: 'Unavailable one',
                actions: [],
                conditions: [{ type: 'cardExists', targetCardName: 'Missing card' }],
              },
              {
                id: 'invalid-two',
                description: 'Unavailable two',
                actions: [],
                conditions: [{ type: 'cardExists', targetCardName: 'Missing card' }],
              },
            ],
          },
          {
            id: 'second',
            description: 'Second branch',
            actions: [{ type: 'draw', count: 1 }],
            namedOPTsToMark: ['second-opt'],
          },
        ],
      },
    };
    G.pendingAbilities = [pending];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'override',
        duration: 'turn',
        useLimit: 1,
        restrictions: {},
      },
    ];

    handleChooseBranch(G, pending, '0', 0);
    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution?.selectedChoiceId).toBe('second');
    expect(G.activeResolution?.phase).toBe('ITERATING_ACTIONS');
    expect(G.activeResolution?.pendingActions).toEqual([{ type: 'draw', count: 1 }]);
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:second-opt']);
  });

  it('skips an unaffordable selected branch and reaches the next continuation', () => {
    const G = createTestGameState({ activeResolution: { phase: 'CHOOSING_BRANCH' } });
    G.playerField.frontLine = [createTestCard({ gameCardId: 'source', color: 'purple' })];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'nested-choose-all-cost-fallback',
        allowChoiceSelectionOverride: true,
        timing: 'onPlayed',
        description: 'Choose one of the following:',
        actions: [],
        choices: [
          {
            id: 'first',
            description: 'First branch',
            actions: [],
            choices: [
              {
                id: 'invalid',
                description: 'Unavailable',
                actions: [],
                conditions: [{ type: 'cardExists', targetCardName: 'Missing card' }],
              },
            ],
          },
          {
            id: 'unaffordable',
            description: 'Unaffordable branch',
            actions: [],
            cost: { ap: 99 },
            namedOPTsToMark: ['unaffordable-opt'],
          },
          {
            id: 'third',
            description: 'Third branch',
            actions: [{ type: 'draw', count: 1 }],
            namedOPTsToMark: ['third-opt'],
          },
        ],
      },
    };
    G.pendingAbilities = [pending];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'override',
        duration: 'turn',
        useLimit: 1,
        restrictions: {},
      },
    ];

    handleChooseBranch(G, pending, '0', 0);
    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution?.selectedChoiceId).toBe('third');
    expect(G.activeResolution?.pendingActions).toEqual([{ type: 'draw', count: 1 }]);
    expect(G.turnHistory.usedNamedAbilities).toEqual(['0:third-opt']);
  });

  it('does not replay completed setup actions when all branches fail their conditions', () => {
    const G = createTestGameState({
      activeResolution: {
        phase: 'CHOOSING_BRANCH',
        preChoiceActionsComplete: true,
        actionIndex: 0,
      },
    });
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'source',
      ability: {
        id: 'no-valid-branches',
        timing: 'onPlayed',
        resolveActionsBeforeChoice: true,
        actions: [{ type: 'draw', count: 1 }],
        choices: [
          {
            id: 'character-only',
            description: 'Use the revealed character.',
            conditions: [
              {
                type: 'savedResultCardMatch',
                resultKey: 'reveal',
                restrictions: { type: 'character' },
              },
            ],
            actions: [{ type: 'draw', count: 2 }],
          },
        ],
      },
    };
    handleChooseBranch(G, pending, '0', 0);
    expect(G.activeResolution).toMatchObject({ phase: 'ITERATING_ACTIONS', actionIndex: 1 });
  });

  it('should transition to ITERATING_ACTIONS if no choices', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: { id: 'a1', timing: 'onPlayed', actions: [] },
    };

    handleChooseBranch(G, pending, '0', 0);
    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
  });

  it('should return WAITING_FOR_INPUT if multiple valid choices exist', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [], conditions: [] },
          { id: 'c2', description: 'Choice 2', actions: [], conditions: [] },
        ],
        actions: [],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);

    const result = handleChooseBranch(G, pending, '0', 0);

    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityChoice',
      playerId: '0',
    });
    expect(G.activeResolution.choices?.length).toBe(2);
    expect(G.activeResolution.phase).toBe('CHOOSING_BRANCH');
  });

  it.each([
    { id: 'a1', allowChoiceSelectionOverride: true },
    { id: 's1-copied-base-sample-legacy-onPlayed-choose-abilities-AbCdEfGhIjKlMnOpQrStU' },
  ])('resolves all valid choices for $id under a matching field effect', (abilityIdentity) => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH', preChoiceActionsComplete: true };
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 's1',
        color: 'purple',
      }),
    ];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        ...abilityIdentity,
        timing: 'onPlayed',
        description: '[When Played] {Choose one} of the following:',
        actions: [{ type: 'draw', count: 1 }],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [{ type: 'draw', count: 2 }] },
          {
            id: 'c2',
            description: 'Choice 2',
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.selectedChoiceId).toBe('choose-all');
    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(pending.ability.actions).toEqual([
      { type: 'draw', count: 2 },
      { type: 'switchState', target: 'self', state: 'active' },
    ]);
  });

  it('continues an active choose-two selection before reconsidering modal overrides', () => {
    const G = createTestGameState();
    G.activeResolution = {
      phase: 'CHOOSING_BRANCH',
      choiceSelectionMode: 'chooseTwo',
      choiceSelectionLimit: 2,
      selectedChoiceIds: ['c1'],
    };
    G.playerField.frontLine = [createTestCard({ gameCardId: 's1', color: 'purple' })];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        allowChoiceSelectionOverride: true,
        description: 'Choose one of the abilities listed below.',
        actions: [],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [] },
          { id: 'c2', description: 'Choice 2', actions: [] },
        ],
      },
    };

    const result = handleChooseBranch(G, pending, '0', 0);

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.activeResolution.selectedChoiceIds).toEqual(['c1']);
    expect(G.activeResolution.choices).toEqual([{ id: 'c2', description: 'Choice 2' }]);
    expect(G.fieldEffects).toHaveLength(1);
  });
  it('runs choice-selection mode actions before presenting modal choices', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        description: 'Choose one of the abilities listed below.',
        actions: [
          {
            type: 'modifyChoiceSelectionMode',
            from: 'chooseOne',
            to: 'chooseTwo',
            duration: 'turn',
            restrictions: { cardNumber: 'UEX02BT/JJK-3-015' },
          },
        ],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [] },
          { id: 'c2', description: 'Choice 2', actions: [] },
        ],
      },
    };

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(G.activeResolution.executingPreChoiceActions).toBe(true);
    expect(G.activeResolution.pendingActions).toEqual(pending.ability.actions);
  });

  it('runs explicitly marked actions before presenting a branch choice', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'draw-before-choice',
        timing: 'onPlayed',
        resolveActionsBeforeChoice: true,
        actions: [{ type: 'draw', count: 1 }],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [] },
          { id: 'c2', description: 'Choice 2', actions: [] },
        ],
      },
    };

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution).toMatchObject({
      phase: 'ITERATING_ACTIONS',
      executingPreChoiceActions: true,
      pendingActions: [{ type: 'draw', count: 1 }],
    });
  });
  it('should run looked-card setup actions before filtering choices that inspect last moved card', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        actions: [
          { type: 'lookAtTopDeck', lookId: 'look-1', count: 1, visibility: 'reveal' },
          { type: 'useLookedCardsResult', lookId: 'look-1', source: 'topRevealedCard' },
        ],
        choices: [
          {
            id: 'c1',
            description: 'Choice 1',
            conditions: [{ type: 'lastMovedCardMatch', restrictions: { type: 'character' } }],
            actions: [{ type: 'draw', count: 2 }],
          },
          {
            id: 'c2',
            description: 'Choice 2',
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      },
    };

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(G.activeResolution.executingPreChoiceActions).toBe(true);
    expect(G.activeResolution.selectedChoiceId).toBeUndefined();
    expect(G.activeResolution.pendingActions).toEqual([
      { type: 'lookAtTopDeck', lookId: 'look-1', count: 1, visibility: 'reveal' },
      { type: 'useLookedCardsResult', lookId: 'look-1', source: 'topRevealedCard' },
    ]);
  });

  it('runs deck-window setup before presenting a branch that moves its looked card', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'branch-first-deck-window',
        timing: 'onPlayed',
        actions: [{ type: 'lookAtTopDeck', lookId: 'look-1', count: 1, visibility: 'look' }],
        choices: [
          {
            id: 'return-top',
            description: 'Return it to the top.',
            actions: [
              {
                type: 'moveLookedCards',
                lookId: 'look-1',
                destination: 'top',
                selectionMin: 1,
                selectionMax: 1,
              },
            ],
          },
        ],
      },
    };

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(G.activeResolution.executingPreChoiceActions).toBe(true);
    expect(G.activeResolution.pendingActions).toEqual(pending.ability.actions);
    expect(G.activeResolution.choices).toBeUndefined();
  });

  it('should resolve all valid modal choices when ability chooseAllIf conditions are met', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 'event-source',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        description:
          '{Choose one} of the following. If Sample Defender is present, {Choose both} instead.',
        actions: [],
        chooseAllIf: [{ type: 'cardExists', targetCardName: 'Sample Defender' }],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [{ type: 'draw', count: 1 }] },
          {
            id: 'c2',
            description: 'Choice 2',
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.selectedChoiceId).toBe('choose-all');
    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(pending.ability.actions).toEqual([
      { type: 'draw', count: 1 },
      { type: 'switchState', target: 'self', state: 'active' },
    ]);
  });

  it('does not convert an unmarked ability even if its description matches the old wording', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 's1',
        color: 'purple',
      }),
    ];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'raid-move',
        timing: 'onPlayed',
        description: 'Choose one of the following:',
        actions: [],
        choices: [
          { id: 'move-to-front', description: 'Move to the front line.', actions: [] },
          { id: 'stay-in-energy', description: 'Stay in the energy line.', actions: [] },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);

    const result = handleChooseBranch(G, pending, '0', 0);

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.activeResolution.selectedChoiceId).toBeUndefined();
  });

  it('should leave non-purple modal choices as choose-one prompts', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 's1',
        color: 'red',
      }),
    ];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        allowChoiceSelectionOverride: true,
        description: '[When Played] Choose one of the following:',
        actions: [],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [] },
          { id: 'c2', description: 'Choice 2', actions: [] },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);

    const result = handleChooseBranch(G, pending, '0', 0);

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.activeResolution.selectedChoiceId).toBeUndefined();
  });

  it('should skip invalid choices before resolving all modal choices', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 's1',
        color: 'purple',
      }),
    ];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        allowChoiceSelectionOverride: true,
        description: '[When Played] Choose one of the following:',
        actions: [],
        choices: [
          { id: 'c1', description: 'Choice 1', actions: [{ type: 'draw', count: 1 }] },
          {
            id: 'c2',
            description: 'Choice 2',
            conditions: [{ type: 'isRaided' }],
            actions: [{ type: 'draw', count: 2 }],
          },
          { id: 'c3', description: 'Choice 3', actions: [{ type: 'draw', count: 3 }] },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockImplementation(
      (_G, choice) => !('id' in choice) || (choice as { id: string }).id !== 'c2',
    );

    handleChooseBranch(G, pending, '0', 0);

    expect(pending.ability.actions).toEqual([
      { type: 'draw', count: 1 },
      { type: 'draw', count: 3 },
    ]);
  });

  it('should not resolve all modal choices when a valid choice has a cost', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    G.playerField.frontLine = [
      createTestCard({
        gameCardId: 's1',
        color: 'purple',
      }),
    ];
    G.fieldEffects = [
      {
        type: 'choiceSelectionModeOverride',
        from: 'chooseOne',
        to: 'chooseAll',
        playerId: '0',
        sourceCardId: 'leader',
        duration: 'turn',
        restrictions: { color: ['purple'] },
      },
    ];
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        allowChoiceSelectionOverride: true,
        description: '[When Played] Choose one of the following:',
        actions: [],
        choices: [
          { id: 'c1', description: 'Choice 1', cost: { ap: 1 }, actions: [] },
          { id: 'c2', description: 'Choice 2', actions: [] },
        ],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);
    vi.spyOn(payCostMutator, 'payCost').mockReturnValue(true);

    const result = handleChooseBranch(G, pending, '0', 0);

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(G.activeResolution.selectedChoiceId).toBeUndefined();
  });

  it('should auto-select and transition if only one valid choice', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        choices: [
          {
            id: 'c1',
            description: 'Choice 1',
            conditions: [{ type: 'cardExists' }],
            actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
          },
          {
            id: 'c2',
            description: 'Choice 2',
            conditions: [{ type: 'isRaided' }],
            actions: [],
          },
        ],
        actions: [],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockImplementation((_G, choice) => {
      return choice.conditions?.[0]?.type === 'cardExists';
    });

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.selectedChoiceId).toBe('c1');
    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(pending.ability.actions.length).toBe(1);
  });

  it('should filter choices based on cost affordance (dry run)', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        choices: [
          { id: 'c1', description: 'Affordable', cost: { ap: 1 }, actions: [], conditions: [] },
          { id: 'c2', description: 'Too Expensive', cost: { ap: 2 }, actions: [], conditions: [] },
        ],
        actions: [],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);
    const payCostSpy = vi
      .spyOn(payCostMutator, 'payCost')
      .mockImplementation((_G, cost, _cardId, _pId, _selId, dryRun) => {
        if (dryRun) {
          return (cost as AbilityCost).ap === 1;
        }
        return true;
      });

    handleChooseBranch(G, pending, '0', 0);

    // Should auto-select c1 because c2 is too expensive
    expect(G.activeResolution.selectedChoiceId).toBe('c1');
    expect(G.activeResolution.phase).toBe('CHECKING_COST');
    expect(pending.ability.cost).toEqual({ ap: 1 });
    expect(payCostSpy).toHaveBeenCalledWith(
      expect.anything(),
      { ap: 1 },
      's1',
      '0',
      undefined,
      true,
    );
    expect(payCostSpy).toHaveBeenCalledWith(
      expect.anything(),
      { ap: 2 },
      's1',
      '0',
      undefined,
      true,
    );
  });

  it('should auto-skip to actions if all choices are filtered by cost', () => {
    const G = createTestGameState();
    G.activeResolution = { phase: 'CHOOSING_BRANCH' };
    const pending: PendingAbility = {
      playerId: '0',
      sourceCardId: 's1',
      ability: {
        id: 'a1',
        timing: 'onPlayed',
        choices: [
          { id: 'c1', description: 'Too expensive', cost: { ap: 2 }, actions: [], conditions: [] },
        ],
        actions: [],
      },
    };

    vi.spyOn(queries, 'conditionsMet').mockReturnValue(true);
    vi.spyOn(payCostMutator, 'payCost').mockReturnValue(false);

    handleChooseBranch(G, pending, '0', 0);

    expect(G.activeResolution.phase).toBe('ITERATING_ACTIONS');
    expect(G.activeResolution.selectedChoiceId).toBeUndefined();
  });
});
