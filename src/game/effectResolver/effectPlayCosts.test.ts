import { INVALID_MOVE } from 'boardgame.io/core';
import { describe, expect, it } from 'vitest';
import { CardAbility, getActiveResolutionDecisionToken } from '@core-types';
import { triggerAbilities, resolvePendingAbilityQueue } from '../effectResolver';
import {
  orchestrateConfirmAbilityTargets,
  resolveCardPlacement,
  selectAbilityChoice,
  selectAbilityTarget,
} from './logic/abilityMoves';
import { createTestCard, createTestField, createTestGameState } from '../test/factories';
import { moves as mainMoves } from '../moves/main';

function createSourceAbilityCard(abilities: CardAbility[]) {
  return createTestCard({
    gameCardId: 'source-card',
    name: 'Effect Play Source',
    cardNumber: 'TEST-EFFECT-SOURCE',
    color: 'green',
    apCost: 1,
    requiredEnergy: 0,
    abilities,
  });
}

function createTargetCard() {
  return createTestCard({
    gameCardId: 'hand-target',
    name: 'Effect Play Target',
    cardNumber: 'TEST-EFFECT-TARGET',
    color: 'green',
    type: 'character',
    apCost: 1,
    requiredEnergy: 0,
    power: 3000,
    abilities: [],
  });
}

function createAbilityCostPlayAbility(): CardAbility {
  return {
    id: 'ability-cost-play',
    timing: 'activateMain',
    cost: { ap: 1 },
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        playState: 'active',
        zones: ['hand'],
        restrictions: { color: ['green'], type: 'character', energyMax: 2, apMax: 1 },
      },
    ],
  };
}

function createChoiceCostPlayAbility(): CardAbility {
  return {
    id: 'choice-cost-play',
    timing: 'activateMain',
    actions: [],
    choices: [
      {
        id: 'paid-play',
        description: 'Pay 1 AP to play',
        cost: { ap: 1 },
        actions: [
          {
            type: 'playCard',
            target: 'choice',
            playState: 'active',
            zones: ['hand'],
            restrictions: { color: ['green'], type: 'character', energyMax: 2, apMax: 1 },
          },
        ],
      },
      {
        id: 'draw-one',
        description: 'Draw a card',
        actions: [{ type: 'draw', targetPlayer: 'self', count: 1 }],
      },
      {
        id: 'draw-two',
        description: 'Draw two cards',
        actions: [{ type: 'draw', targetPlayer: 'self', count: 2 }],
      },
    ],
  };
}

function createFlaggedAbilityCostPlayAbility(): CardAbility {
  return {
    id: 'flagged-ability-cost-play',
    timing: 'activateMain',
    cost: { ap: 1 },
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        playState: 'active',
        zones: ['hand'],
        paySelectedCardCost: true,
        restrictions: { color: ['green'], type: 'character', energyMax: 2, apMax: 1 },
      },
    ],
  };
}

function createFlaggedIgnoreEnergyPlayAbility(): CardAbility {
  return {
    id: 'flagged-ignore-energy-play',
    timing: 'activateMain',
    actions: [
      {
        type: 'playCard',
        target: 'choice',
        playState: 'active',
        zones: ['hand'],
        paySelectedCardCost: true,
        restrictions: {
          color: ['green'],
          type: 'character',
          energyMax: 4,
          apMax: 1,
          ignoreEnergy: true,
        },
      },
    ],
  };
}

function createState(apAvailable: number, sourceAbility: CardAbility) {
  const source = createSourceAbilityCard([sourceAbility]);
  const target = createTargetCard();
  const G = createTestGameState({
    stage: 'main',
    playerField: createTestField({
      apAvailable,
      frontLine: [source],
      hand: [target],
    }),
  });

  return { G, sourceId: source.gameCardId, targetId: target.gameCardId };
}

describe('effect-play AP costs', () => {
  it('requires explicit ability AP cost before a playCard effect can begin', () => {
    const { G, sourceId, targetId } = createState(0, createAbilityCostPlayAbility());

    const result = mainMoves.activateMainAbility(G, '0', sourceId, 'ability-cost-play');

    expect(result).toBe(INVALID_MOVE);
    expect(G.stage).toBe('main');
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.hand.some((card) => card.gameCardId === targetId)).toBe(true);
    expect(G.pendingAbilities).toHaveLength(0);
  });

  it('pays explicit ability AP cost once and still completes the effect-play at 0 AP', () => {
    const { G, sourceId, targetId } = createState(1, createAbilityCostPlayAbility());

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: sourceId,
      specificAbilityId: 'ability-cost-play',
    });

    const start = resolvePendingAbilityQueue(G, '0');
    expect(start).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget' }),
    );
    expect(G.playerField.apAvailable).toBe(0);

    selectAbilityTarget(
      G,
      targetId,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    const confirm = orchestrateConfirmAbilityTargets(G, '0');
    expect(confirm).toEqual(expect.objectContaining({ status: 'CONTINUE' }));
    if (confirm.status !== 'CONTINUE') {
      expect.fail('Expected target confirmation to continue effect-play resolution');
    }

    const queuedPlay = resolvePendingAbilityQueue(G, '0', confirm.initialCount);
    expect(queuedPlay).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities' }),
    );

    const placement = resolveCardPlacement(G, '0', 'frontLine');
    expect(placement).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.frontLine.some((card) => card.gameCardId === targetId)).toBe(true);
  });

  it('filters unaffordable choice-cost playCard branches out of the prompt', () => {
    const { G, sourceId } = createState(0, createChoiceCostPlayAbility());

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: sourceId,
      specificAbilityId: 'choice-cost-play',
    });

    const result = resolvePendingAbilityQueue(G, '0');

    expect(result).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );
    expect(G.activeResolution?.choices).toEqual([
      { id: 'draw-one', description: 'Draw a card' },
      { id: 'draw-two', description: 'Draw two cards' },
    ]);
  });

  it('pays a choice AP cost once before resolving playCard', () => {
    const paidPlayAbility: CardAbility = {
      ...createChoiceCostPlayAbility(),
      choices: [
        createChoiceCostPlayAbility().choices![0],
        {
          id: 'skip-play',
          description: 'Do nothing',
          actions: [],
        },
      ],
    };
    const { G, sourceId, targetId } = createState(1, paidPlayAbility);

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: sourceId,
      specificAbilityId: 'choice-cost-play',
    });

    const start = resolvePendingAbilityQueue(G, '0');
    expect(start).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityChoice' }),
    );

    const choice = selectAbilityChoice(
      G,
      'paid-play',
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    expect(choice).not.toBe(INVALID_MOVE);
    if (choice === INVALID_MOVE) {
      expect.fail('Expected paid-play choice to be selectable');
    }

    const afterChoice = resolvePendingAbilityQueue(G, '0', choice.initialCount);
    expect(afterChoice).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget' }),
    );
    expect(G.playerField.apAvailable).toBe(0);

    selectAbilityTarget(
      G,
      targetId,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    const confirm = orchestrateConfirmAbilityTargets(G, '0');
    expect(confirm).toEqual(expect.objectContaining({ status: 'CONTINUE' }));
    if (confirm.status !== 'CONTINUE') {
      expect.fail('Expected paid-play target confirmation to continue effect-play resolution');
    }

    const queuedPlay = resolvePendingAbilityQueue(G, '0', confirm.initialCount);
    expect(queuedPlay).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities' }),
    );

    const placement = resolveCardPlacement(G, '0', 'frontLine');
    expect(placement).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.frontLine.some((card) => card.gameCardId === targetId)).toBe(true);
  });

  it('requires the selected card AP cost when paySelectedCardCost is enabled', () => {
    const { G, sourceId } = createState(1, createFlaggedAbilityCostPlayAbility());

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: sourceId,
      specificAbilityId: 'flagged-ability-cost-play',
    });

    const result = resolvePendingAbilityQueue(G, '0');

    expect(result).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.hand).toHaveLength(1);
    expect(G.playerField.frontLine).toHaveLength(1);
  });

  it('pays both ability AP and selected card AP when paySelectedCardCost is enabled', () => {
    const { G, sourceId, targetId } = createState(2, createFlaggedAbilityCostPlayAbility());

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: sourceId,
      specificAbilityId: 'flagged-ability-cost-play',
    });

    const start = resolvePendingAbilityQueue(G, '0');
    expect(start).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget' }),
    );
    expect(G.playerField.apAvailable).toBe(1);

    selectAbilityTarget(
      G,
      targetId,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    const confirm = orchestrateConfirmAbilityTargets(G, '0');
    expect(confirm).toEqual(expect.objectContaining({ status: 'CONTINUE' }));
    if (confirm.status !== 'CONTINUE') {
      expect.fail('Expected target confirmation to continue flagged effect-play resolution');
    }

    const queuedPlay = resolvePendingAbilityQueue(G, '0', confirm.initialCount);
    expect(queuedPlay).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities' }),
    );

    const placement = resolveCardPlacement(G, '0', 'frontLine');
    expect(placement).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.frontLine.some((card) => card.gameCardId === targetId)).toBe(true);
  });

  it('still allows flagged selected-card plays to ignore energy when requested', () => {
    const source = createSourceAbilityCard([createFlaggedIgnoreEnergyPlayAbility()]);
    const target = createTestCard({
      gameCardId: 'energy-heavy-target',
      name: 'Energy Heavy Target',
      cardNumber: 'TEST-EFFECT-TARGET-ENERGY',
      color: 'green',
      type: 'character',
      apCost: 1,
      requiredEnergy: 4,
      power: 3000,
      abilities: [],
    });
    const G = createTestGameState({
      stage: 'main',
      playerField: createTestField({
        apAvailable: 1,
        energyAvailable: 0,
        frontLine: [source],
        hand: [target],
      }),
    });

    triggerAbilities(G, 'activateMain', {
      playerId: '0',
      sourceCardId: source.gameCardId,
      specificAbilityId: 'flagged-ignore-energy-play',
    });

    const start = resolvePendingAbilityQueue(G, '0');
    expect(start).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget' }),
    );
    expect(G.activeResolution?.validTargets).toContain(target.gameCardId);

    selectAbilityTarget(
      G,
      target.gameCardId,
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );
    const confirm = orchestrateConfirmAbilityTargets(G, '0');
    expect(confirm).toEqual(expect.objectContaining({ status: 'CONTINUE' }));
    if (confirm.status !== 'CONTINUE') {
      expect.fail(
        'Expected target confirmation to continue ignore-energy flagged effect-play resolution',
      );
    }

    const queuedPlay = resolvePendingAbilityQueue(G, '0', confirm.initialCount);
    expect(queuedPlay).toEqual(
      expect.objectContaining({ status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities' }),
    );

    const placement = resolveCardPlacement(G, '0', 'frontLine');
    expect(placement).toEqual(expect.objectContaining({ status: 'COMPLETE' }));
    expect(G.playerField.apAvailable).toBe(0);
    expect(G.playerField.frontLine.some((card) => card.gameCardId === target.gameCardId)).toBe(
      true,
    );
  });
});
