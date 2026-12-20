import { resolvedBpDelta } from '../../../attributes/resolvedFieldAttributes';
import { describe, it, expect } from 'vitest';
import {
  CardAbility,
  GameState,
  getActiveResolutionDecisionToken,
  GrantCostReplacementAction,
} from '@core-types';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { triggerAbilities, resolvePendingAbilityQueue } from '../../../effectResolver';
import {
  CHOICE_SUBSTITUTE_TRIGGER,
  CHOICE_CHAINED_SUBSTITUTE,
  CHOICE_CONTINUE_TRIGGER,
  CHOICE_PAY_ORIGINAL_COST,
  CHOICE_PAY_REPLACEMENT_COST,
  CHOICE_USE_ORIGINAL_TARGET,
  CHOICE_USE_REPLACEMENT_TARGET,
  applyAbilityReplacements,
} from './applyAbilityReplacements';
import { orchestration } from '../../../moves/ability';
import { INVALID_MOVE } from 'boardgame.io/core';

function setupOpponentTurnState() {
  const G = createTestGameState();
  G.combatState.attackerId = '1';
  return G;
}

function costReplacementAction(options?: {
  optional?: boolean;
  with?: GrantCostReplacementAction['with'];
}): GrantCostReplacementAction {
  return {
    type: 'grantCostReplacement',
    target: 'self',
    timing: 'activateMain',
    replace: { ap: 1 },
    with: options?.with ?? { placeFromHandToSideline: true, sidelineCount: 1 },
    optional: options?.optional,
  };
}

function riskyDiceAbility(): CardAbility {
  return {
    id: 'random-token-main',
    timing: 'activateMain',
    actions: [
      {
        type: 'chooseTarget',
        target: 'choice',
        count: 1,
        restrictions: {
          zones: ['frontLine', 'energyLine'],
          targetField: 'self',
          type: 'character',
          minSelection: 1,
          maxSelection: 1,
        },
      },
      {
        type: 'modifyBP',
        target: 'lastChosen',
        amount: 1000,
        duration: 'turn',
      },
    ],
  };
}

function targetReplacementEffect(): Extract<
  GameState['fieldEffects'][number],
  { type: 'replacementEffect' }
> {
  return {
    type: 'replacementEffect',
    value: 'targetPromptReplacement',
    effectType: 'targetPromptReplacement',
    replacementEffectId: 'out-effect-1',
    sourceCardId: 'out-card',
    playerId: '0',
    duration: 'turn',
    oneShot: true,
    consume: 'onReplacementTargetConfirmed',
    activationMatcher: {
      controller: 'self',
      timing: 'activateMain',
      sourceRestrictions: { name: 'SampleEA' },
    },
    targetReplacement: {
      replace: riskyDiceAbility().actions[0] as CardAbility['actions'][number] & {
        type: 'chooseTarget';
      },
      with: {
        type: 'chooseTarget',
        target: 'choice',
        count: 1,
        restrictions: {
          zones: ['frontLine'],
          targetField: 'opponent',
          type: 'character',
          minSelection: 1,
          maxSelection: 1,
        },
      },
      replaceStrategy: 'firstMatchingAction',
      branchMode: 'offerOriginalAndReplacement',
    },
  };
}

function acceptLifeTrigger(G: Parameters<typeof resolvePendingAbilityQueue>[0]) {
  const step = resolvePendingAbilityQueue(G, '0');
  return G.activeResolution?.phase === 'AWAITING_OPTIONAL_CONFIRM'
    ? resolvePendingAbilityQueue(G, '0')
    : step;
}

describe('Trigger Ability Replacements', () => {
  it('suppresses printed trigger substitution providers while retaining granted providers', () => {
    const G = setupOpponentTurnState();
    const provider = createTestCard({
      gameCardId: 'provider',
      abilities: [
        {
          id: 'printed-provider',
          timing: 'duringOpponentsTurn',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['draw'],
                to: 'get',
                replacementAbility: { actions: [] },
              },
            },
          ],
        },
      ],
      tempAbilities: [],
      suppressionEffects: [{ duration: 'turn', scope: 'base' }],
    });
    provider.tempAbilities = [{ ...provider.abilities[0]!, id: 'granted-provider' }];
    G.playerField.frontLine = [provider];
    const ability = {
      id: 'draw-trigger',
      timing: 'onTrigger' as const,
      triggerType: 'draw' as const,
      actions: [],
    };

    const result = applyAbilityReplacements(
      G,
      createTestCard({ gameCardId: 'trigger' }),
      ability,
      '0',
      'onTrigger',
    );
    expect(result.requiresQueue).toBe(true);
  });

  it('wraps AP-cost Activate:Main abilities with original and replacement cost choices', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'costReplacementActor',
      abilities: [
        {
          id: 'costReplacementActor-cost-replacement',
          timing: 'continuous',
          actions: [costReplacementAction({ optional: true })],
        },
      ],
    });
    G.playerField.frontLine = [source];

    const ability = {
      id: 'copied-main',
      timing: 'activateMain' as const,
      cost: { ap: 1 },
      namedOPT: 'copied-main-opt',
      actions: [{ type: 'draw' as const, count: 1 }],
    };

    const result = applyAbilityReplacements(G, source, ability, '0', 'activateMain');

    expect(result.requiresQueue).toBe(true);
    expect(result.originalCost).toEqual({ ap: 1 });
    expect(result.ability.id).toBe('copied-main');
    expect(result.ability.cost).toBeUndefined();
    expect(result.ability.choices).toEqual([
      {
        id: CHOICE_PAY_ORIGINAL_COST,
        description: 'Pay the original cost.',
        cost: { ap: 1 },
        actions: [{ type: 'draw', count: 1 }],
        namedOPTsToMark: ['copied-main-opt'],
      },
      {
        id: CHOICE_PAY_REPLACEMENT_COST,
        description: 'Pay the replacement cost.',
        cost: { placeFromHandToSideline: true, sidelineCount: 1 },
        actions: [{ type: 'draw', count: 1 }],
        namedOPTsToMark: ['copied-main-opt'],
      },
    ]);
  });

  it('does not wrap non-Activate:Main abilities with AP cost replacements', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'costReplacementActor',
      abilities: [
        {
          id: 'costReplacementActor-cost-replacement',
          timing: 'continuous',
          actions: [costReplacementAction({ with: { placeFromHandToSideline: true } })],
        },
      ],
    });

    const ability = {
      id: 'trigger-with-ap',
      timing: 'onTrigger' as const,
      triggerType: 'draw' as const,
      cost: { ap: 1 },
      actions: [{ type: 'draw' as const, count: 1 }],
    };

    const result = applyAbilityReplacements(G, source, ability, '0', 'onTrigger');

    expect(result.requiresQueue).toBe(false);
    expect(result.ability).toBe(ability);
    expect(result.originalCost).toEqual({ ap: 1 });
  });

  it('wraps a matching Activate:Main target prompt with original and replacement target choices', () => {
    const G = createTestGameState();
    const riskyDice = createTestCard({
      gameCardId: 'random-token',
      name: 'SampleEA',
    });
    G.playerField.frontLine = [riskyDice, createTestCard({ gameCardId: 'ally-target' })];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opponent-target' })];
    G.fieldEffects = [targetReplacementEffect()];

    const result = applyAbilityReplacements(G, riskyDice, riskyDiceAbility(), '0', 'activateMain');

    expect(result.requiresQueue).toBe(true);
    expect(result.ability.id).toBe('random-token-main');
    expect(result.ability.choices?.map((choice) => choice.id)).toEqual([
      CHOICE_USE_ORIGINAL_TARGET,
      CHOICE_USE_REPLACEMENT_TARGET,
    ]);
    expect(result.ability.choices?.[0].actions[0]).toMatchObject({
      type: 'chooseTarget',
      restrictions: { targetField: 'self' },
    });
    expect(result.ability.choices?.[1].actions[0]).toMatchObject({
      type: 'chooseTarget',
      restrictions: { targetField: 'opponent', zones: ['frontLine'] },
      targetReplacementEffectId: 'out-effect-1',
      targetReplacementProviderSourceCardId: 'out-card',
    });
  });

  it('does not apply a target replacement to non-matching cards or when the replacement has no legal target', () => {
    const G = createTestGameState();
    const notRiskyDice = createTestCard({
      gameCardId: 'not-random-token',
      name: 'Not SampleEA',
    });
    G.playerField.frontLine = [notRiskyDice, createTestCard({ gameCardId: 'ally-target' })];
    G.fieldEffects = [targetReplacementEffect()];

    const wrongCardResult = applyAbilityReplacements(
      G,
      notRiskyDice,
      riskyDiceAbility(),
      '0',
      'activateMain',
    );
    expect(wrongCardResult.requiresQueue).toBe(false);

    const riskyDice = createTestCard({ gameCardId: 'random-token', name: 'SampleEA' });
    G.playerField.frontLine = [riskyDice, createTestCard({ gameCardId: 'ally-target-2' })];
    G.playerTwoField.frontLine = [];

    const noTargetResult = applyAbilityReplacements(
      G,
      riskyDice,
      riskyDiceAbility(),
      '0',
      'activateMain',
    );
    expect(noTargetResult.requiresQueue).toBe(false);
  });

  it('consumes the one-shot field effect after the replacement target is confirmed', () => {
    const G = createTestGameState();
    const riskyDice = createTestCard({
      gameCardId: 'random-token',
      name: 'SampleEA',
      abilities: [riskyDiceAbility()],
    });
    const allyTarget = createTestCard({ gameCardId: 'ally-target' });
    const opponentTarget = createTestCard({ gameCardId: 'opponent-target' });
    G.playerField.frontLine = [riskyDice, allyTarget];
    G.playerTwoField.frontLine = [opponentTarget];
    G.fieldEffects = [targetReplacementEffect()];

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: riskyDice.gameCardId,
      specificAbilityId: 'random-token-main',
    });

    const choicePrompt = resolvePendingAbilityQueue(G, '0');
    expect(choicePrompt).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' });
    expect(
      orchestration.pickChoice(
        G,
        '0',
        CHOICE_USE_REPLACEMENT_TARGET,
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution?.validTargets).toEqual(['opponent-target']);

    expect(
      orchestration.pickAbilityTarget(
        G,
        'opponent-target',
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toBeUndefined();
    expect(
      orchestration.confirmAbilityTargets(
        G,
        '0',
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toMatchObject({ status: 'COMPLETE' });

    expect(G.fieldEffects.filter((effect) => effect.type === 'replacementEffect')).toHaveLength(0);
    expect(resolvedBpDelta(G, opponentTarget)).toBe(1000);
    expect(resolvedBpDelta(G, allyTarget)).toBe(0);
  });

  it('does not consume the field effect when the original target branch is used', () => {
    const G = createTestGameState();
    const riskyDice = createTestCard({
      gameCardId: 'random-token',
      name: 'SampleEA',
      abilities: [riskyDiceAbility()],
    });
    const allyTarget = createTestCard({ gameCardId: 'ally-target' });
    const opponentTarget = createTestCard({ gameCardId: 'opponent-target' });
    G.playerField.frontLine = [riskyDice, allyTarget];
    G.playerTwoField.frontLine = [opponentTarget];
    G.fieldEffects = [targetReplacementEffect()];

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: riskyDice.gameCardId,
      specificAbilityId: 'random-token-main',
    });

    resolvePendingAbilityQueue(G, '0');
    expect(
      orchestration.pickChoice(
        G,
        '0',
        CHOICE_USE_ORIGINAL_TARGET,
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toMatchObject({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution?.validTargets).toEqual(
      expect.arrayContaining(['random-token', 'ally-target']),
    );
    expect(G.activeResolution?.validTargets).not.toContain('opponent-target');

    expect(
      orchestration.pickAbilityTarget(
        G,
        'ally-target',
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toBeUndefined();
    expect(
      orchestration.confirmAbilityTargets(
        G,
        '0',
        getActiveResolutionDecisionToken(G.activeResolution!, G.stage!)!,
      ),
    ).toMatchObject({ status: 'COMPLETE' });

    expect(G.fieldEffects.filter((effect) => effect.type === 'replacementEffect')).toHaveLength(1);
    expect(resolvedBpDelta(G, allyTarget)).toBe(1000);
    expect(resolvedBpDelta(G, opponentTarget)).toBe(0);
  });

  it('offers conversion choice for draw/active triggers when converter is on front line', () => {
    const G = setupOpponentTurnState();

    const converter = createTestCard({
      gameCardId: 'converter',
      abilities: [
        {
          id: 'fixtureCR-convert-to-get',
          timing: 'duringOpponentsTurn',
          namedOPT: 'fixtureCR-convert-to-get',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['draw', 'active'],
                to: 'get',
                replacementAbility: {
                  actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
                },
              },
            },
          ],
        },
      ],
    });

    const triggerCard = createTestCard({
      gameCardId: 'trigger-card',
      abilities: [
        {
          id: 'draw-trigger',
          timing: 'onTrigger',
          triggerType: 'draw',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    G.playerField.frontLine = [converter];
    G.playerField.life = [triggerCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'trigger-card' });
    expect(G.pendingAbilities.length).toBe(1);

    const res = acceptLifeTrigger(G);
    expect(res.status).toBe('WAITING_FOR_INPUT');
    expect(res.stage).toBe('pickAbilityChoice');

    const expectedChoiceId = `${CHOICE_SUBSTITUTE_TRIGGER}-converter`;
    expect(G.activeResolution?.choices?.some((c) => c.id === expectedChoiceId)).toBe(true);
    expect(G.activeResolution?.triggerSubstitutionDecision).toEqual({
      family: 'triggerSubstitution',
      decisionId: expect.any(String),
      revision: 1,
      ownerId: '0',
      orderedChoiceIds: [CHOICE_CONTINUE_TRIGGER, expectedChoiceId],
      equivalenceGroups: [
        expect.objectContaining({
          equivalenceGroupId: expect.any(String),
          choiceIds: [CHOICE_CONTINUE_TRIGGER],
        }),
        expect.objectContaining({
          equivalenceGroupId: expect.any(String),
          choiceIds: [expectedChoiceId],
        }),
      ],
    });
  });

  it('groups equivalent trigger substitutions without removing their dispatchable choices', () => {
    const G = setupOpponentTurnState();
    const makeConverter = (gameCardId: string) =>
      createTestCard({
        gameCardId,
        abilities: [
          {
            id: `${gameCardId}-convert`,
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'replacementEffect',
                effectType: 'specialTriggerHandRedirect',
                triggerSubstitution: {
                  from: ['draw'],
                  to: 'get',
                  replacementAbility: {
                    actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
                  },
                },
              },
            ],
          },
        ],
      });
    const firstConverter = makeConverter('first-converter');
    const secondConverter = makeConverter('second-converter');
    const triggerCard = createTestCard({
      gameCardId: 'grouped-draw-trigger',
      abilities: [
        {
          id: 'grouped-draw',
          timing: 'onTrigger',
          triggerType: 'draw',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    G.playerField.frontLine = [firstConverter, secondConverter];
    G.playerField.life = [triggerCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId });
    acceptLifeTrigger(G);

    const decision = G.activeResolution?.triggerSubstitutionDecision;
    const firstChoiceId = `${CHOICE_SUBSTITUTE_TRIGGER}-${firstConverter.gameCardId}`;
    const secondChoiceId = `${CHOICE_SUBSTITUTE_TRIGGER}-${secondConverter.gameCardId}`;
    expect(G.activeResolution?.choices?.map((choice) => choice.id)).toEqual([
      CHOICE_CONTINUE_TRIGGER,
      firstChoiceId,
      secondChoiceId,
    ]);
    expect(decision?.equivalenceGroups).toEqual([
      expect.objectContaining({
        choiceIds: [CHOICE_CONTINUE_TRIGGER],
      }),
      expect.objectContaining({
        choiceIds: [firstChoiceId, secondChoiceId],
      }),
    ]);
  });

  it('creates distinct decision identities for equivalent trigger prompts sharing a correlation ID', () => {
    const createDecision = () => {
      const G = setupOpponentTurnState();
      const converter = createTestCard({
        gameCardId: 'same-correlation-converter',
        abilities: [
          {
            id: 'same-correlation-convert',
            timing: 'duringOpponentsTurn',
            actions: [
              {
                type: 'replacementEffect',
                effectType: 'specialTriggerHandRedirect',
                triggerSubstitution: {
                  from: ['draw'],
                  to: 'get',
                  replacementAbility: {
                    actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
                  },
                },
              },
            ],
          },
        ],
      });
      const triggerCard = createTestCard({
        gameCardId: 'same-correlation-trigger',
        abilities: [
          {
            id: 'same-correlation-draw',
            timing: 'onTrigger',
            triggerType: 'draw',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });
      G.playerField.frontLine = [converter];
      G.playerField.life = [triggerCard];

      triggerAbilities(G, 'onTrigger', {
        playerId: '0',
        sourceCardId: triggerCard.gameCardId,
        correlationId: 'shared-correlation',
      });
      acceptLifeTrigger(G);
      const decision = G.activeResolution?.triggerSubstitutionDecision;
      if (!decision) throw new Error('Expected trigger substitution decision');
      return decision;
    };

    const first = createDecision();
    const second = createDecision();

    expect(first.decisionId).not.toBe(second.decisionId);
    expect(first.revision).toBe(second.revision);
  });

  it('applies trigger substitution restrictions to the revealed trigger card', () => {
    const G = setupOpponentTurnState();

    const converter = createTestCard({
      gameCardId: 'rly-converter',
      abilities: [
        {
          id: 'rly-green-color-trigger',
          timing: 'duringOpponentsTurn',
          conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              restrictions: { color: ['green'], hasTriggerType: 'color' },
              triggerSubstitution: {
                from: ['color'],
                to: 'color',
                replacementAbility: {
                  actions: [{ type: 'draw', count: 1 }],
                },
              },
            },
          ],
        },
      ],
    });

    const greenColorTrigger = createTestCard({
      gameCardId: 'green-color-trigger',
      color: 'green',
      abilities: [
        {
          id: 'green-color',
          timing: 'onTrigger',
          triggerType: 'color',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    G.playerField.frontLine = [converter];
    G.playerField.life = [greenColorTrigger];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'green-color-trigger' });
    let res = acceptLifeTrigger(G);
    expect(res.status).toBe('WAITING_FOR_INPUT');
    expect(
      G.activeResolution?.choices?.some(
        (c) => c.id === `${CHOICE_SUBSTITUTE_TRIGGER}-rly-converter`,
      ),
    ).toBe(true);

    const redColorTrigger = createTestCard({
      gameCardId: 'red-color-trigger',
      color: 'red',
      abilities: [
        {
          id: 'red-color',
          timing: 'onTrigger',
          triggerType: 'color',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    const G2 = setupOpponentTurnState();
    G2.playerField.frontLine = [converter];
    G2.playerField.life = [redColorTrigger];

    triggerAbilities(G2, 'onTrigger', { playerId: '0', sourceCardId: 'red-color-trigger' });
    res = acceptLifeTrigger(G2);
    expect(res.status).not.toBe('WAITING_FOR_INPUT');
    expect(
      G2.activeResolution?.choices?.some(
        (c) => c.id === `${CHOICE_SUBSTITUTE_TRIGGER}-rly-converter`,
      ),
    ).not.toBe(true);
  });

  it('offers ReplacementProvider play instead for get triggers and consumes named OPT on choice', () => {
    const G = setupOpponentTurnState();

    const replacementProvider = createTestCard({
      gameCardId: 'replacementProvider',
      abilities: [
        {
          id: 'replacementProvider-play-instead',
          timing: 'duringOpponentsTurn',
          namedOPT: 'replacementProvider-play-instead',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['get'],
                to: 'get',
                replacementAbility: {
                  cost: { placeFromHandToSideline: true },
                  actions: [
                    { type: 'playCard', target: 'self', playState: 'resting', zones: ['hand'] },
                  ],
                },
              },
            },
          ],
        },
      ],
    });
    const triggerCard = createTestCard({
      gameCardId: 'get-trigger-card',
      requiredEnergy: 0,
      abilities: [
        {
          id: 'get-trigger',
          timing: 'onTrigger',
          triggerType: 'get',
          actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
        },
      ],
    });

    G.playerField.energyLine = [replacementProvider];
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-cost-card', name: 'Hand Cost Card' })];
    G.playerField.life = [triggerCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'get-trigger-card' });
    const res = acceptLifeTrigger(G);
    expect(res.status).toBe('WAITING_FOR_INPUT');
    expect(res.stage).toBe('pickAbilityChoice');

    const expectedChoiceId = `${CHOICE_SUBSTITUTE_TRIGGER}-replacementProvider`;
    expect(G.activeResolution?.choices?.some((c) => c.id === expectedChoiceId)).toBe(true);
    expect(
      G.activeResolution?.ability?.choices?.find((c) => c.id === expectedChoiceId)?.cost,
    ).toEqual({
      placeFromHandToSideline: true,
    });

    const decision = G.activeResolution?.triggerSubstitutionDecision;
    const choiceResult = orchestration.pickChoice(G, '0', expectedChoiceId, {
      decisionId: decision!.decisionId,
      revision: decision!.revision,
    });
    expect(G.turnHistory.usedNamedAbilities).toContain('0:replacementProvider-play-instead');
    expect(choiceResult).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution?.validTargets).toContain('hand-cost-card');
  });

  it('allows convert and play instead chain in a single choice set', () => {
    const G = setupOpponentTurnState();

    const converter = createTestCard({
      gameCardId: 'converter',
      abilities: [
        {
          id: 'fixtureCR-convert-to-get',
          timing: 'duringOpponentsTurn',
          namedOPT: 'fixtureCR-convert-to-get',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['draw', 'active'],
                to: 'get',
                replacementAbility: {
                  actions: [{ type: 'moveToZone', target: 'self', destinationZone: 'hand' }],
                },
              },
            },
          ],
        },
      ],
    });
    const secondConverter = structuredClone(converter);
    secondConverter.gameCardId = 'second-converter';
    secondConverter.abilities![0]!.id = 'second-fixtureCR-convert-to-get';

    const replacementProvider = createTestCard({
      gameCardId: 'replacementProvider',
      abilities: [
        {
          id: 'replacementProvider-play-instead',
          timing: 'duringOpponentsTurn',
          namedOPT: 'replacementProvider-play-instead',
          actions: [
            {
              type: 'replacementEffect',
              effectType: 'specialTriggerHandRedirect',
              triggerSubstitution: {
                from: ['get'],
                to: 'get',
                replacementAbility: {
                  cost: { placeFromHandToSideline: true },
                  actions: [
                    { type: 'playCard', target: 'self', playState: 'resting', zones: ['hand'] },
                  ],
                },
              },
            },
          ],
        },
      ],
    });

    const triggerCard = createTestCard({
      gameCardId: 'draw-trigger-card',
      requiredEnergy: 0,
      abilities: [
        {
          id: 'draw-trigger',
          timing: 'onTrigger',
          triggerType: 'draw',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });

    G.playerField.frontLine = [converter, secondConverter];
    G.playerField.energyLine = [replacementProvider];
    G.playerField.hand = [createTestCard({ gameCardId: 'hand-cost-card', name: 'Hand Cost Card' })];
    G.playerField.life = [triggerCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: 'draw-trigger-card' });
    const res = acceptLifeTrigger(G);
    expect(res.status).toBe('WAITING_FOR_INPUT');

    const expectedChainId = `${CHOICE_CHAINED_SUBSTITUTE}-converter-replacementProvider`;
    const secondChainId = `${CHOICE_CHAINED_SUBSTITUTE}-${secondConverter.gameCardId}-replacementProvider`;
    const firstDirectId = `${CHOICE_SUBSTITUTE_TRIGGER}-converter`;
    const secondDirectId = `${CHOICE_SUBSTITUTE_TRIGGER}-${secondConverter.gameCardId}`;
    expect(G.activeResolution?.choices?.some((c) => c.id === expectedChainId)).toBe(true);

    const decision = G.activeResolution?.triggerSubstitutionDecision;
    expect(decision).toMatchObject({
      family: 'triggerSubstitution',
      ownerId: '0',
      orderedChoiceIds: [
        CHOICE_CONTINUE_TRIGGER,
        expectedChainId,
        firstDirectId,
        secondChainId,
        secondDirectId,
      ],
    });
    expect(
      decision?.equivalenceGroups.find((group) => group.choiceIds.includes(expectedChainId)),
    ).toMatchObject({
      choiceIds: [expectedChainId, secondChainId],
    });
    expect(
      decision?.equivalenceGroups.find((group) => group.choiceIds.includes(firstDirectId)),
    ).toMatchObject({
      choiceIds: [firstDirectId, secondDirectId],
    });

    expect(
      orchestration.pickChoice(G, '0', expectedChainId, {
        decisionId: decision!.decisionId,
        revision: decision!.revision + 1,
      }),
    ).toBe(INVALID_MOVE);

    expect(orchestration.pickChoice(G, '0', expectedChainId)).toBe(INVALID_MOVE);

    const activeChoices = G.activeResolution!.choices!;
    const chainIndex = activeChoices.findIndex((choice) => choice.id === expectedChainId);
    const [filteredOutChoice] = activeChoices.splice(chainIndex, 1);
    expect(
      orchestration.pickChoice(G, '0', expectedChainId, {
        decisionId: decision!.decisionId,
        revision: decision!.revision,
      }),
    ).toBe(INVALID_MOVE);
    activeChoices.splice(chainIndex, 0, filteredOutChoice!);

    const choiceResult = orchestration.pickChoice(G, '0', expectedChainId, {
      decisionId: decision!.decisionId,
      revision: decision!.revision,
    });
    expect(choiceResult).toEqual({
      status: 'WAITING_FOR_INPUT',
      playerId: '0',
      stage: 'pickAbilityTarget',
    });
    expect(G.activeResolution?.validTargets).toContain('hand-cost-card');
    expect(G.activeResolution?.replacementProvenance).toMatchObject({
      decisionId: decision!.decisionId,
      revision: decision!.revision,
      equivalenceGroupId: expect.any(String),
      selectedChoiceId: expectedChainId,
    });
    expect(G.pendingAbilities[0]?.replacementProvenance).toEqual(
      G.activeResolution?.replacementProvenance,
    );
    expect(G.turnHistory.usedNamedAbilities).toContain('0:replacementProvider-play-instead');
    expect(G.turnHistory.usedNamedAbilities).toContain('0:fixtureCR-convert-to-get');
  });
});
