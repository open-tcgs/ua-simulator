import { skipPendingAbility } from './logic/abilityMoves/abilityInputHandlers';
import { setupChoiceTest } from '../test/setupChoiceTest';
import { moveCard } from './mutators/moveCard';
import { canPlayCard } from './queries/canPlayCard';
import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { getGrantedAbilities } from '../selectors/cardRuntime';
import { isAbilitySuppressed } from './queries/isAbilitySuppressed';
import { getEffectiveEnergyGeneration } from './queries/getEffectiveEnergyGeneration';
import { getEffectiveMergedKeywordValue } from './queries/cardKeywords';
import type { Card } from '../../types/card/publicTypes';
import type { CardAbility } from '../../types/actions/publicTypes';
import type { Events, RandomAPI } from '../../types/integrations/boardgameio';
import type { GameEvent } from '../../types/gameEvent/schema';
import type { GameState } from '../../types/gameState/state';
import { getActiveResolutionDecisionToken } from '../../types/gameState/resolution/resolutionDecision';
import { describe, it, expect } from 'vitest';
import { Ctx } from 'boardgame.io';

import { triggerAbilities, resolveEffect, resolvePendingAbilityQueue } from '.';
import { GameTestDriver, createTestCtx, createTestGameState, createTestCard } from '../test';
import { createOnTriggerRaidAbility } from '../abilities';
import { resolveAbilitiesStage, pickAbilityChoiceStage } from '../stages/ability';
import { executeActions } from './execute';
import { commitTriggers } from './logic/commitTriggers';
import { orchestration as abilityOrchestration } from '../moves/ability';
import { recordTargetHistoryForAction } from './logic/confirmAbilityTargets/executeActionStep';

type MoveArgs = {
  G: GameState;
  ctx: Ctx;
  events: Events;
  log: { setMetadata: (metadata: unknown) => void };
  random: RandomAPI;
  playerID: string;
};

export function setupEffectTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
  });

  return { G, ctx };
}

describe('Effect System - Atoms', () => {
  it('uses each confirmed choice for the next lastChosen condition', async () => {
    const ability = {
      id: 'sequential-last-chosen',
      timing: 'onPlayed' as const,
      actions: [
        {
          type: 'chooseTarget' as const,
          target: 'choice' as const,
          count: 1,
          restrictions: { zones: ['frontLine' as const], minSelection: 1, maxSelection: 1 },
        },
        {
          type: 'chooseTarget' as const,
          target: 'choice' as const,
          count: 1,
          restrictions: { zones: ['frontLine' as const], minSelection: 1, maxSelection: 1 },
          conditions: [
            {
              type: 'cardExists' as const,
              checkProperty: 'lastChosen' as const,
              restrictions: { apMin: 2 },
            },
          ],
        },
        {
          type: 'draw' as const,
          count: 1,
          conditions: [
            {
              type: 'cardExists' as const,
              checkProperty: 'lastChosen' as const,
              restrictions: { apMax: 1 },
            },
          ],
        },
      ],
    };
    const makeDriver = (tailRestrictions: { apMin?: number; apMax?: number }) => {
      const scenarioAbility = {
        ...ability,
        actions: [
          ...ability.actions.slice(0, 2),
          {
            ...ability.actions[2],
            conditions: [
              {
                type: 'cardExists' as const,
                checkProperty: 'lastChosen' as const,
                restrictions: tailRestrictions,
              },
            ],
          },
        ],
      };
      const driver = new GameTestDriver();
      driver.addCard(
        createTestCard({ gameCardId: 'source', abilities: [scenarioAbility], apCost: 0 }),
        { zone: 'hand', id: 'source' },
      );
      driver.addCard(createTestCard({ gameCardId: 'target-a', apCost: 2 }), {
        zone: 'frontLine',
        id: 'target-a',
      });
      driver.addCard(createTestCard({ gameCardId: 'target-b', apCost: 1 }), {
        zone: 'frontLine',
        id: 'target-b',
      });
      driver.addCard(createTestCard({ gameCardId: 'draw-card' }), {
        zone: 'deck',
        id: 'draw-card',
      });
      driver.setLife('0', 2).setLife('1', 2).updateAvailableAp('0', 3).updateResources('0');
      return driver;
    };
    const driver = makeDriver({ apMax: 1 });

    expect((await driver.playCard('source', 'frontLine')).applied).toBe(true);
    const handBeforeChoices = driver.G.playerField.hand.length;
    await expect(driver.waitForActivePlayerStage('0', 'pickAbilityTarget')).resolves.toBeDefined();
    expect((await driver.pickTarget('target-a')).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);
    await expect(driver.waitForActivePlayerStage('0', 'pickAbilityTarget')).resolves.toBeDefined();
    expect((await driver.pickTarget('target-b')).applied).toBe(true);
    expect((await driver.confirmAbilityTargets()).applied).toBe(true);

    expect(driver.G.playerField.hand).toHaveLength(handBeforeChoices + 1);
    expect(driver.pending).toHaveLength(0);

    const sameDriver = makeDriver({ apMin: 2 });
    expect((await sameDriver.playCard('source', 'frontLine')).applied).toBe(true);
    const sameHandBeforeChoices = sameDriver.G.playerField.hand.length;
    await expect(
      sameDriver.waitForActivePlayerStage('0', 'pickAbilityTarget'),
    ).resolves.toBeDefined();
    expect((await sameDriver.pickTarget('target-a')).applied).toBe(true);
    expect((await sameDriver.confirmAbilityTargets()).applied).toBe(true);
    await expect(
      sameDriver.waitForActivePlayerStage('0', 'pickAbilityTarget'),
    ).resolves.toBeDefined();
    expect((await sameDriver.pickTarget('target-a')).applied).toBe(true);
    expect((await sameDriver.confirmAbilityTargets()).applied).toBe(true);
    expect(sameDriver.G.playerField.hand).toHaveLength(sameHandBeforeChoices + 1);
  });

  it('consumes the prior lastChosen condition reference before later actions', () => {
    const { G } = setupEffectTest();
    const source = createTestCard({ gameCardId: 'source-card' });
    const prior = createTestCard({ name: 'Prior', gameCardId: 'prior-card' });
    const current = createTestCard({ name: 'Current', gameCardId: 'current-card' });
    G.playerField.frontLine = [source, prior, current];
    G.playerField.deck = [
      createTestCard({ gameCardId: 'draw-1' }),
      createTestCard({ gameCardId: 'draw-2' }),
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['current-card'],
      targetHistory: [['prior-card'], ['current-card']],
      actionIndex: 0,
    };

    const action = {
      type: 'draw' as const,
      count: 1,
      conditions: [
        {
          type: 'cardExists' as const,
          checkProperty: 'lastChosen' as const,
          targetCardName: 'Prior',
        },
      ],
    };
    const handBefore = G.playerField.hand.length;
    executeActions(G, [action, action], source.gameCardId, '0', 0, {
      playerId: '0',
      lastChosenConditionTargetIds: ['prior-card'],
    });

    expect(G.playerField.hand).toHaveLength(handBefore + 1);
  });

  it('deduplicates consecutive identical confirmed selections', () => {
    const { G } = setupEffectTest();
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      targets: ['same-card'],
      targetHistory: [['same-card']],
      actionIndex: 0,
    };

    recordTargetHistoryForAction(G, { type: 'draw', count: 1 }, ['same-card']);

    expect(G.activeResolution.targetHistory).toEqual([['same-card']]);
  });

  describe('chooseTarget', () => {
    it('binds confirmed targets without moving or modifying cards', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-card' });
      const target = createTestCard({ gameCardId: 'target-card' });
      G.playerField.frontLine = [source, target];

      const result = executeActions(
        G,
        [{ type: 'chooseTarget', target: 'choice', chosenTargets: ['target-card'] }],
        source.gameCardId,
        '0',
      );

      expect(result).toBe(1);
      expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual([
        'source-card',
        'target-card',
      ]);
      expect(G.playerField.sidelined).toEqual([]);
    });
  });

  describe('chooseScalar', () => {
    it('pauses resolution and records the scalar choice bounds', () => {
      const { G } = setupEffectTest();
      G.activeResolution = {
        playerId: '0',
        sourceCardId: 'source-card',
        actionIndex: 0,
      };

      const result = executeActions(
        G,
        [{ type: 'chooseScalar', resultKey: 'selected-required-energy', min: 0, max: 8 }],
        'source-card',
        '0',
      );

      expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'chooseScalar', playerId: '0' });
      expect(G.activeResolution.scalarChoice).toEqual({
        resultKey: 'selected-required-energy',
        min: 0,
        max: 8,
        options: undefined,
      });
    });
  });

  describe('forceBlockPair', () => {
    it('stores a turn-scoped targeted must-block pair', () => {
      const { G } = setupEffectTest();

      const result = executeActions(
        G,
        [
          {
            type: 'forceBlockPair',
            target: 'choice',
            chosenTargets: ['forced-blocker', 'hiyuki'],
            targetGroups: [
              { count: 1, restrictions: { targetField: 'opponent', zones: ['frontLine'] } },
              { count: 1, restrictions: { targetField: 'self', zones: ['frontLine'] } },
            ],
            duration: 'turn',
          },
        ],
        'tafuku',
        '0',
      );

      expect(result).toBe(1);
      expect(G.fieldEffects).toContainEqual({
        type: 'forceBlockPair',
        blockerCardId: 'forced-blocker',
        attackerCardId: 'hiyuki',
        sourceCardId: 'tafuku',
        playerId: '0',
        duration: 'turn',
      });
    });
  });

  describe('createStateChangeRestriction', () => {
    it('stores a source-bound automatic-ready restriction for the last chosen target', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'void-source' });
      const target = createTestCard({ gameCardId: 'locked-target' });
      G.playerField.energyLine = [source];
      G.playerTwoField.frontLine = [target];
      G.activeResolution = {
        sourceCardId: source.gameCardId,
        playerId: '0',
        targets: [target.gameCardId],
        targetHistory: [[target.gameCardId]],
      };

      const actions = [
        {
          type: 'createStateChangeRestriction',
          target: 'lastChosen',
          restrictionKind: 'preventAutomaticReady',
          fromState: 'resting',
          toState: 'active',
          duringPhases: ['start', 'end'],
          duration: 'whileSourceOnField',
        },
      ] as unknown as Parameters<typeof executeActions>[1];

      const result = executeActions(G, actions, source.gameCardId, '0');

      expect(result).toBe(1);
      expect(G.fieldEffects).toContainEqual({
        type: 'stateChangeRestriction',
        restrictionKind: 'preventAutomaticReady',
        sourceCardId: source.gameCardId,
        playerId: '0',
        targetCardId: target.gameCardId,
        targetOwner: '1',
        fromState: 'resting',
        toState: 'active',
        duringPhases: ['start', 'end'],
        duration: 'whileSourceOnField',
      });
    });
  });

  describe('winGame', () => {
    it('sets a pending card-effect game end and stops later actions', () => {
      const { G } = setupEffectTest();
      G.playerField.deck = [createTestCard({ gameCardId: 'would-stay-in-deck' })];
      const handSize = G.playerField.hand.length;

      const result = executeActions(
        G,
        [
          { type: 'winGame', winner: 'self' },
          { type: 'draw', count: 1 },
        ],
        'source-card',
        '0',
      );

      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
      expect(G.pendingGameEnd).toEqual({
        winner: '0',
        reason: 'cardEffect',
        sourceCardId: 'source-card',
      });
      expect(G.playerField.deck).toHaveLength(1);
      expect(G.playerField.hand).toHaveLength(handSize);
    });
  });

  describe('preventHandPlay', () => {
    it('prevents the acting player from playing cards from hand this turn', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({
        gameCardId: 'source-card',
        abilities: [
          {
            id: 'source-prevent-hand-play',
            timing: 'activateMain',
            actions: [{ type: 'preventHandPlay', duration: 'turn' }],
          },
        ],
      });
      const handCard = createTestCard({
        gameCardId: 'hand-card',
        requiredEnergy: 0,
        apCost: 0,
      });

      G.playerField.frontLine = [source];
      G.playerField.hand = [handCard];

      expect(canPlayCard(G, G.playerField, handCard, '0', { sourceZone: 'hand' })).toBe(true);

      resolveEffect(G, source.abilities[0], source.gameCardId, '0');

      expect(canPlayCard(G, G.playerField, handCard, '0', { sourceZone: 'hand' })).toBe(false);
      expect(canPlayCard(G, G.playerField, handCard, '1', { sourceZone: 'hand' })).toBe(true);
      expect(canPlayCard(G, G.playerField, handCard, '0', { sourceZone: 'sidelined' })).toBe(true);
    });
  });

  describe('delayedTrigger', () => {
    it('records a one-shot delayed trigger field effect', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-card' });

      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            triggerRestrictions: { name: 'Kirito', affinity: 'ALO', targetField: 'self' },
            delayedAbility: {
              id: 'source-delayed-draw',
              timing: 'onPlayed',
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(G.fieldEffects).toContainEqual(
        expect.objectContaining({
          type: 'delayedTrigger',
          timing: 'onPlayed',
          observerId: 'source-delayed-draw',
          sourceCardId: source.gameCardId,
          playerId: '0',
          duration: 'turn',
          useLimit: 1,
        }),
      );
    });

    it('records and blocks a one-shot delayed trigger once-per-turn observer after use', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-card' });

      G.playerField.frontLine = [source];
      G.turnHistory.usedAbilities = ['source-delayed-draw'];

      const count = executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            oncePerTurn: true,
            delayedAbility: {
              id: 'source-delayed-draw',
              timing: 'onPlayed',
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(count).toBe(0);
      expect(G.fieldEffects.filter((effect) => effect.type === 'delayedTrigger')).toHaveLength(0);
    });
  });

  describe('placeUnder', () => {
    it('places a selected source card under a selected destination card', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-card' });
      const openDestination = createTestCard({
        gameCardId: 'open-destination',
        name: 'Open Destination',
      });
      const occupiedDestination = createTestCard({
        gameCardId: 'occupied-destination',
        name: 'Open Destination',
        cardsUnder: [
          {
            ...createTestCard({ gameCardId: 'under-card' }),
            visibility: 'private',
          },
        ],
      });
      const cardToAttach = createTestCard({
        gameCardId: 'card-to-attach',
        name: 'Card To Attach',
      });
      const ability = {
        id: 'place-under-target',
        timing: 'activateMain',
        actions: [
          {
            type: 'placeUnder',
            target: 'choice',
            count: 1,
            chosenTargets: ['card-to-attach'],
            sourceRestrictions: {
              zones: ['sidelined'],
              name: 'Card To Attach',
              minSelection: 0,
              maxSelection: 1,
            },
            destinationRestrictions: {
              zones: ['frontLine'],
              name: 'Open Destination',
              cardsUnderCount: {
                operator: '==',
                value: 0,
                visibility: 'private',
              },
            },
            visibility: 'private',
          },
        ],
      } satisfies CardAbility;

      G.playerField.frontLine = [source, openDestination, occupiedDestination];
      G.playerField.sidelined = [cardToAttach];
      G.activeResolution = {
        sourceCardId: source.gameCardId,
        playerId: '0',
      };

      const destinationPrompt = executeActions(G, ability.actions, source.gameCardId, '0');
      expect(destinationPrompt).toEqual({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickAbilityTarget',
        playerId: '0',
      });
      expect(G.activeResolution?.validTargets).toEqual(['open-destination']);

      executeActions(
        G,
        [{ ...ability.actions[0], chosenTargets: ['open-destination'] }],
        source.gameCardId,
        '0',
      );

      expect(openDestination.cardsUnder?.map((card) => card.gameCardId)).toEqual([
        'card-to-attach',
      ]);
      expect(openDestination.cardsUnder?.[0]?.visibility).toBe('private');
      expect(occupiedDestination.cardsUnder?.map((card) => card.gameCardId)).toEqual([
        'under-card',
      ]);
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).not.toContain(
        'card-to-attach',
      );
    });
  });

  describe('Seba action atoms', () => {
    it('dealDamage removes opponent life and exposes the damaged trigger card', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-damage' });
      const lifeCard = createTestCard({ gameCardId: 'opponent-life-trigger' });

      G.playerField.frontLine = [source];
      G.playerTwoField.life = [lifeCard, createTestCard({ gameCardId: 'opponent-life-safe' })];

      executeActions(G, [{ type: 'dealDamage', count: 1 }], source.gameCardId, '0');

      expect(G.playerTwoField.life).toHaveLength(1);
      expect(G.playerTwoField.life[0].gameCardId).toBe('opponent-life-safe');
    });

    it('moves opponent failed raid trigger to opponent hand and not active player hand (issue #419)', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-damage' });
      const raidCard = createTestCard({
        gameCardId: 'opponent-raid-card',
        name: 'Raid Unit',
        raidTargets: ['Base Unit'],
        abilities: [createOnTriggerRaidAbility('opponent-raid-card')],
      });

      G.playerField.frontLine = [source];
      G.playerField.hand = [];
      G.playerTwoField.life = [raidCard];
      G.playerTwoField.frontLine = [];
      G.playerTwoField.energyLine = [];
      G.playerTwoField.hand = [];

      G.activeResolution = {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: source.gameCardId,
        turnPlayerId: '0',
      };

      executeActions(G, [{ type: 'dealDamage', count: 1 }], source.gameCardId, '0');

      // Finish the damage effect, then let only the owner use the buffered Raid trigger.
      G.activeResolution = undefined;
      expect(commitTriggers(G, '0')).toMatchObject({ triggered: true });
      expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({
        stage: 'resolveAbilities',
        playerId: '1',
      });
      expect(
        abilityOrchestration.resolveNextAbility(
          G,
          '1',
          getActiveResolutionDecisionToken(G.activeResolution, 'resolveAbilities'),
        ),
      ).toMatchObject({ status: 'COMPLETE' });

      // The raid card must return to the damaged opponent's hand (Player 1)
      expect(G.playerTwoField.hand.some((c) => c.gameCardId === 'opponent-raid-card')).toBe(true);
      // The raid card must NOT be in the attacking player's hand (Player 0)
      expect(G.playerField.hand.some((c) => c.gameCardId === 'opponent-raid-card')).toBe(false);
    });

    it('records exactly one reveal event per damaged life card on multi-card damage (Review 1 P1)', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-damage' });
      const lifeCard1 = createTestCard({
        gameCardId: 'opponent-life-1',
        cardNumber: 'OPP-001',
        name: 'Opponent Unit 1',
      });
      const lifeCard2 = createTestCard({
        gameCardId: 'opponent-life-2',
        cardNumber: 'OPP-002',
        name: 'Opponent Unit 2',
      });

      G.playerField.frontLine = [source];
      G.playerTwoField.life = [lifeCard1, lifeCard2];

      executeActions(G, [{ type: 'dealDamage', count: 2 }], source.gameCardId, '0');

      const revealEvents1 = G.turnHistory.events.filter(
        (e) => e.type === 'reveal' && e.cardId === 'opponent-life-1',
      );
      const revealEvents2 = G.turnHistory.events.filter(
        (e) => e.type === 'reveal' && e.cardId === 'opponent-life-2',
      );

      expect(revealEvents1).toHaveLength(1);
      expect(revealEvents2).toHaveLength(1);

      const publicReveals1 = (G.publicReveals ?? []).filter((r) => r.cardId === 'opponent-life-1');
      const publicReveals2 = (G.publicReveals ?? []).filter((r) => r.cardId === 'opponent-life-2');
      expect(publicReveals1).toHaveLength(1);
      expect(publicReveals2).toHaveLength(1);
    });

    it('populates cardSnapshot on reveal events for non-combat damage (Review 1 P2)', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-damage' });
      const lifeCard = createTestCard({
        gameCardId: 'opponent-life-snap',
        cardNumber: 'SNAP-001',
        name: 'Snapshot Unit',
        power: 3000,
        type: 'character',
      });

      G.playerField.frontLine = [source];
      G.playerTwoField.life = [lifeCard];

      executeActions(G, [{ type: 'dealDamage', count: 1 }], source.gameCardId, '0');

      const revealEvent = G.turnHistory.events.find(
        (e) => e.type === 'reveal' && e.cardId === 'opponent-life-snap',
      );

      expect(revealEvent).toBeDefined();
      expect(
        revealEvent && 'cardSnapshot' in revealEvent ? revealEvent.cardSnapshot : undefined,
      ).toEqual(
        expect.objectContaining({
          cardNumber: 'SNAP-001',
          name: 'Snapshot Unit',
          type: 'character',
        }),
      );
    });

    it('copyBaseAbilities copies on-played and attack abilities from the raided base', () => {
      const { G } = setupEffectTest();
      const base = createTestCard({
        gameCardId: 'base-seba',
        abilities: [
          {
            id: 'base-on-played',
            timing: 'onPlayed',
            actions: [{ type: 'draw', count: 1 }],
          },
          {
            id: 'base-on-attack',
            timing: 'onAttack',
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
          {
            id: 'base-main',
            timing: 'activateMain',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });
      const suit = createTestCard({
        gameCardId: 'invisibility-suit',
        isRaided: true,
        raidedCard: base.gameCardId,
        cardsUnder: [base],
      });

      G.playerField.frontLine = [suit];

      const copiedCount = executeActions(
        G,
        [{ type: 'copyBaseAbilities', abilityTimings: ['onPlayed', 'onAttack'] }],
        suit.gameCardId,
        '0',
      );

      expect(copiedCount).toBe(2);
      expect(getGrantedAbilities(suit, G).map((ability) => ability.id)).toEqual([
        'invisibility-suit-copied-base-base-on-played',
        'invisibility-suit-copied-base-base-on-attack',
      ]);
      expect(getGrantedAbilities(suit, G).map((ability) => ability.duration)).toEqual([
        'permanent',
        'permanent',
      ]);
    });

    it('preventMovement records a field effect for the opponent movement lane', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-movement-lock' });
      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'preventMovement',
            sourceZone: 'energyLine',
            destinationZone: 'frontLine',
            duration: 'untilStartOfNextTurn',
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(G.fieldEffects).toContainEqual({
        type: 'movementRestriction',
        sourceZone: 'energyLine',
        destinationZone: 'frontLine',
        targetPlayer: 'opponent',
        sourceCardId: 'source-movement-lock',
        playerId: '0',
        duration: 'untilStartOfNextTurn',
      });
    });

    it('preventBlocking records a chosen-card-scoped field effect', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-block-lock' });
      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'preventBlocking',
            chosenTargets: ['chosen-blocker'],
            duration: 'turn',
            restrictions: { bpBelowBase: true },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(G.fieldEffects).toContainEqual({
        type: 'blockingRestriction',
        targetCardIds: ['chosen-blocker'],
        restrictions: { bpBelowBase: true },
        sourceCardId: 'source-block-lock',
        sourceAffinities: '',
        playerId: '0',
        duration: 'turn',
      });
    });

    it('preventBlocking records first-attack scope for chosen targets', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-block-lock' });
      G.playerField.frontLine = [source];

      const result = executeActions(
        G,
        [
          {
            type: 'preventBlocking',
            chosenTargets: ['chosen-blocker'],
            duration: 'turn',
            blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(result).toBe(1);
      expect(G.fieldEffects).toContainEqual({
        type: 'blockingRestriction',
        targetCardIds: ['chosen-blocker'],
        sourceCardId: 'source-block-lock',
        sourceAffinities: '',
        playerId: '0',
        duration: 'turn',
        blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
      });
    });

    it('preventBlocking with first-attack scope and zero chosen targets creates no field effect', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-block-lock' });
      G.playerField.frontLine = [source];

      const result = executeActions(
        G,
        [
          {
            type: 'preventBlocking',
            chosenTargets: [],
            duration: 'turn',
            blockingScope: { type: 'firstAttackByRestrictedCardOpponent' },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(result).toBe(0);
      expect(G.fieldEffects).toEqual([]);
    });

    it('preventAttacking records a chosen-card-scoped field effect', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-attack-lock' });
      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'preventAttacking',
            chosenTargets: ['chosen-attacker'],
            duration: 'untilStartOfNextTurn',
            restrictions: { type: 'character' },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(G.fieldEffects).toContainEqual({
        type: 'attackingRestriction',
        targetCardIds: ['chosen-attacker'],
        restrictions: { type: 'character' },
        sourceCardId: 'source-attack-lock',
        sourceAffinities: '',
        playerId: '0',
        duration: 'untilStartOfNextTurn',
      });
    });

    it('modifySnipeTargetRestrictions records a source-scoped target restriction', () => {
      const { G } = setupEffectTest();
      const source = createTestCard({ gameCardId: 'source-snipe-lock' });
      G.playerField.frontLine = [source];

      executeActions(
        G,
        [
          {
            type: 'modifySnipeTargetRestrictions',
            target: 'self',
            duration: 'turn',
            restrictions: { bpMax: 2499 },
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(G.fieldEffects).toContainEqual({
        type: 'snipeTargetRestriction',
        attackerCardIds: ['source-snipe-lock'],
        restrictions: { bpMax: 2499 },
        sourceCardId: 'source-snipe-lock',
        playerId: '0',
        duration: 'turn',
      });
    });
  });

  describe('Card 1: When Played; Draw 1, Sideline 1', () => {
    it('should draw 1 and sideline self when played', () => {
      const { G } = setupEffectTest();

      const card1: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-1',
        name: 'Card 1',
        abilities: [
          {
            id: 'card-1-played',
            timing: 'onPlayed',
            description: 'When Played; Draw 1, Sideline 1',
            actions: [
              { type: 'draw', count: 1 },
              { type: 'sideline', target: 'self', count: 1 },
            ],
          },
        ],
      };

      // Put card 1 in front line
      G.playerField.frontLine = [card1];
      const initialHandSize = G.playerField.hand.length;

      // Trigger 'onPlayed'
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'card-1' });

      // Verify Draw 1
      expect(G.playerField.hand.length).toBe(initialHandSize + 1);

      // Verify Sideline 1 (self)
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'card-1')).toBe(true);
      expect(G.playerField.frontLine[0]).toBeUndefined();
    });
  });

  describe('Card 2: Complex Conditions and Choices', () => {
    it('Impact (1) should be active if sidelined count >= 15', () => {
      const { G } = setupEffectTest();
      const card2: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-2',
        abilities: [
          {
            id: 'card-2-impact',
            timing: 'duringYourTurn',
            description: 'If you have 15+ in sideline, gain Impact (1)',
            conditions: [{ type: 'sidelineCount', operator: '>=', value: 15 }],
            actions: [{ type: 'gainKeyword', target: 'self', keyword: 'impact' }],
          },
        ],
      };

      G.playerField.frontLine = [card2];

      // Test 1: < 15
      triggerAbilities(G, 'duringYourTurn', { playerId: '0' });
      expect(getEffectiveMergedKeywordValue(card2, 'impact', G, '0')).toBe(0);

      // Test 2: >= 15
      G.playerField.sidelined = Array.from({ length: 15 }, () =>
        createTestCard({ color: 'purple' }),
      );
      triggerAbilities(G, 'duringYourTurn', { playerId: '0' });
      expect(getEffectiveMergedKeywordValue(card2, 'impact', G, '0')).toBe(1);
    });

    it('When Played: sideline others, draw matching', () => {
      const { G } = setupEffectTest();
      const other1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'other-1' };
      const other2 = { ...createTestCard({ color: 'purple' }), gameCardId: 'other-2' };
      G.playerField.frontLine = [other1, other2];

      const card2Ability: CardAbility = {
        id: 'card-2-played',
        timing: 'onPlayed',
        description: 'You may sideline any number of characters, draw that many',
        actions: [
          // Simulated choice: we tell the engine which IDs were chosen
          { type: 'sideline', target: 'choice', chosenTargets: ['other-1', 'other-2'] },
          { type: 'draw', count: 2 },
        ],
      };

      const card2 = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-2',
        abilities: [card2Ability],
      };
      G.playerField.frontLine.push(card2);

      const initialHand = G.playerField.hand.length;

      // 1. Trigger abilities (should queue the interactive ability)
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'card-2' });

      expect(G.pendingAbilities.length).toBe(1);
      const pending = G.pendingAbilities[0];
      const pendingAction = pending.ability.actions[0];
      expect(pendingAction.type).toBe('sideline');
      if (pendingAction.type !== 'sideline') throw new Error('Expected sideline action');
      expect(pendingAction.target).toBe('choice');

      // Verify validTargets are populated
      // Should include other1, other2, and card2 itself (since they are all on the field)
      const validTargets = pendingAction.validTargets;
      expect(validTargets).toBeDefined();
      expect(validTargets?.length).toBe(3);
      expect(validTargets).toContain('other-1');
      expect(validTargets).toContain('other-2');
      expect(validTargets).toContain('card-2');

      // 2. Now resolve it
      resolveEffect(G, pending.ability, 'card-2', '0');

      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('other-1');
      expect(G.playerField.sidelined.map((c) => c.gameCardId)).toContain('other-2');
      expect(G.playerField.hand.length).toBe(initialHand + 2);
    });

    it('Activate: Main; Play purple card from hand if sidelined by When Played', () => {
      const { G } = setupEffectTest();

      const card2PlayedAbility: CardAbility = {
        id: 'card-2-played-test',
        timing: 'onPlayed',
        description: 'You may sideline characters, draw matching',
        actions: [
          { type: 'sideline', target: 'choice', chosenTargets: ['other-1'] },
          { type: 'draw', count: 1 },
        ],
      };

      const card2ActivateAbility: CardAbility = {
        id: 'card-2-activate-test',
        timing: 'activateMain',
        oncePerTurn: true,
        description: 'Play purple card from hand if sidelined by this card',
        conditions: [
          {
            type: 'historyCheck',
            value: 'sidelinedByThisCardThisTurn',
          },
        ],
        actions: [
          {
            type: 'playCard',
            playState: 'resting',
            target: 'choice',
            destinationZone: 'frontLine',
            restrictions: {
              color: ['purple'],
              energyMax: 3,
              apMax: 1,
              type: 'character',
              zones: ['hand'],
            },
          },
        ],
      };

      const card2 = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-2',
        abilities: [card2PlayedAbility, card2ActivateAbility],
      };

      const other1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'other-1' };
      const playableCard = createTestCard({
        gameCardId: 'playable-1',
        name: 'Playable Purple',
        requiredEnergy: 3,
        apCost: 1,
        color: 'purple',
        type: 'character',
      });

      G.playerField.frontLine = [other1, card2];
      G.playerField.hand = [playableCard];

      // 1. Initial attempt to activate should fail (nothing sidelined yet)
      resolveEffect(G, card2ActivateAbility, 'card-2', '0');
      expect(G.playerField.frontLine).not.toContain(playableCard);

      // 2. Resolve 'onPlayed' (sidelines other-1)
      resolveEffect(G, card2PlayedAbility, 'card-2', '0');
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'other-1')).toBe(true);

      // 3. Now activate should succeed
      card2ActivateAbility.actions[0].chosenTargets = ['playable-1'];
      resolveEffect(G, card2ActivateAbility, 'card-2', '0');
      expect(G.playerField.frontLine.some((c) => c.gameCardId === 'playable-1')).toBe(true);
      expect(
        G.playerField.frontLine.find((c) => c.gameCardId === 'playable-1')?.restForDuration,
      ).toBe(1);

      // 4. Test OPT
      const anotherPlayable = { ...playableCard, gameCardId: 'playable-2' };
      G.playerField.hand = [anotherPlayable];
      card2ActivateAbility.actions[0].chosenTargets = ['playable-2'];
      resolveEffect(G, card2ActivateAbility, 'card-2', '0');
      expect(G.playerField.frontLine).not.toContain(anotherPlayable);
    });
  });

  describe('Card 3: When Sidelined; If sidelined by one of your abilities, draw 1.', () => {
    it('should draw 1 when sidelined by an ability', () => {
      const { G } = setupEffectTest();

      const card3: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-3',
        name: 'Card 3',
        abilities: [
          {
            id: 'card-3-sidelined',
            timing: 'onSidelined',
            description: 'When Sidelined; If sidelined by one of your abilities, draw 1.',
            conditions: [
              {
                type: 'historyCheck',
                value: 'sidelinedThisTurn',
              },
            ],
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      };

      // Put card 3 in front line
      G.playerField.frontLine = [card3];
      const initialHandSize = G.playerField.hand.length;

      // We can manually trigger it to test the logic
      G.turnHistory.sidelinedThisTurn = true;
      triggerAbilities(G, 'onSidelined', { playerId: '0', sourceCardId: 'card-3' });

      expect(G.playerField.hand.length).toBe(initialHandSize + 1);
    });
  });

  describe('Card 4: Choose 2 AP cards and switch them to active', () => {
    it('should activate AP cards', () => {
      const { G } = setupEffectTest();

      // Use up 2 AP
      // Use up 2 AP and make sure they are available
      G.playerField.apLine[0].isAvailable = true;
      G.playerField.apLine[0].isUsed = true;
      G.playerField.apLine[1].isAvailable = true;
      G.playerField.apLine[1].isUsed = true;

      const card4Ability: CardAbility = {
        id: 'card-4-activate',
        timing: 'onPlayed',
        description: 'Choose 2 AP cards and switch them to active',
        actions: [
          {
            type: 'switchState',
            target: 'all',
            state: 'active',
            restrictions: { name: 'AP' },
          },
        ],
      };

      // Trigger the effect
      resolveEffect(G, card4Ability, 'card-4', '0');

      // Verify AP cards are active (isUsed = false)
      expect(G.playerField.apLine[0].isUsed).toBe(false);
      expect(G.playerField.apLine[1].isUsed).toBe(false);
    });
  });

  describe('Card 5: Activate Main; Resting; +1 energy gen', () => {
    it('should gain energy generation and then be sidelined at end of Main Phase', () => {
      const { G } = setupEffectTest();

      const card5: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-5',
        name: 'Card 5',
        restForDuration: 0,
        abilities: [
          {
            id: 'card-5-activate',
            timing: 'activateMain',
            description: 'Gain 1 energy generation',
            cost: { resting: true },
            actions: [{ type: 'gainEnergyGeneration', target: 'self', amount: 1 }],
          },
          {
            id: 'card-5-eot',
            timing: 'onMainPhaseEnd',
            description: 'At the end of the turn, sideline this character',
            actions: [{ type: 'sideline', target: 'self' }],
          },
        ],
      };

      G.playerField.frontLine = [card5];

      // 1. Activate ability
      const activateAbility = card5.abilities?.find((a) => a.timing === 'activateMain');
      if (!activateAbility) throw new Error('Ability not found');
      resolveEffect(G, activateAbility, 'card-5', '0');

      expect(card5.restForDuration).toBe(1);
      expect(card5.energyGeneration).toBe(1);
      expect(getEffectiveEnergyGeneration(G, card5, '0')).toBe(2);

      // 2. End main phase (triggers onMainPhaseEnd)
      triggerAbilities(G, 'onMainPhaseEnd', { playerId: '0' });

      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'card-5')).toBe(true);
      expect(G.playerField.frontLine[0]).toBeUndefined();
    });
  });

  describe('Card 6: Raid and Multi-Attack', () => {
    it('should pay 1 AP to restand after attack', () => {
      const { G } = setupEffectTest();
      const card6: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'card-6',
        restForDuration: 1,
        abilities: [
          {
            id: 'card-6-restand',
            timing: 'onAttackEnd',
            description: 'Pay 1 AP: Switch to active',
            cost: { ap: 1 },
            actions: [{ type: 'switchState', target: 'self', state: 'active' }],
          },
        ],
      };

      G.playerField.frontLine = [card6];
      G.playerField.apAvailable = 1;

      const restandAbility = card6.abilities?.find((a) => a.timing === 'onAttackEnd');
      if (!restandAbility) throw new Error('Ability not found');
      resolveEffect(G, restandAbility, 'card-6', '0');
      expect(card6.restForDuration).toBe(0);
      expect(G.playerField.apAvailable).toBe(0);
    });

    it('When Played: gains BP, Double Attack, and Snipe on 3rd attack', () => {
      const { G } = setupEffectTest();

      const card6Ability: CardAbility = {
        id: 'card-6-played',
        timing: 'onPlayed',
        description: 'Gains 1000 BP, Double Attack, and conditional Snipe',
        actions: [
          { type: 'modifyBP', target: 'self', amount: 1000 },
          { type: 'gainKeyword', target: 'self', keyword: 'doubleAttack' },
        ],
      };

      // The "Snipe on 3rd attack" is another ability this card has or gains.
      const snipeAbility: CardAbility = {
        id: 'card-6-snipe',
        timing: 'onAttack',
        description: 'Third attack gains Snipe',
        conditions: [{ type: 'attackCount', operator: '==', value: 3 }],
        actions: [{ type: 'gainKeyword', target: 'self', keyword: 'snipe', duration: 'attack' }],
      };

      const card6: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'card-6',
        abilities: [card6Ability, snipeAbility],
      };

      G.playerField.frontLine = [card6];

      // 1. Resolve When Played
      resolveEffect(G, card6Ability, 'card-6', '0');
      expect(resolvedBpDelta(G, card6)).toBe(1000);
      expect(getEffectiveMergedKeywordValue(card6, 'doubleAttack', G, '0')).toBe(1);

      // 2. Test Snipe on 3rd attack
      G.turnHistory.attackCount['card-6'] = 3;
      triggerAbilities(G, 'onAttack', { playerId: '0', sourceCardId: 'card-6' });
      expect(getEffectiveMergedKeywordValue(card6, 'snipe', G, '0')).toBe(1);
    });
  });

  describe('Card 7: Requirement check', () => {
    it('should only activate if a 4000+ BP card exists', () => {
      const { G } = setupEffectTest();
      const card7Ability: CardAbility = {
        id: 'card-7-activate',
        timing: 'activateMain',
        description: 'Sideline self, draw 2 if 4000+ BP card exists',
        conditions: [{ type: 'cardExists', operator: '>=', value: 4000 }],
        cost: { resting: true, sidelineSelf: true },
        actions: [{ type: 'draw', count: 2 }],
      };

      const card7: Card = {
        ...createTestCard({ color: 'purple' }),
        restForDuration: 0,
        gameCardId: 'card-7',
        abilities: [card7Ability],
      };
      G.playerField.frontLine = [card7];
      const initialHand = G.playerField.hand.length;

      // Fail condition
      resolveEffect(G, card7Ability, 'card-7', '0');
      expect(G.playerField.hand.length).toBe(initialHand);

      // Pass condition
      const fatCard = { ...createTestCard({ color: 'purple' }), power: 4000 };
      G.playerField.energyLine = [fatCard];
      resolveEffect(G, card7Ability, 'card-7', '0');
      expect(G.playerField.hand.length).toBe(initialHand + 2);
    });
  });

  describe('Card 8: Deck manipulation', () => {
    it('When Played: Look at top 2, purple to sideline', () => {
      const { G } = setupEffectTest();
      const topCard = {
        ...createTestCard({ color: 'purple' }),
        name: 'Target Purple',
        gameCardId: 'purple-id',
      };
      const secondCard = {
        ...createTestCard({ color: 'yellow' }),
        name: 'Other',
        gameCardId: 'yellow-id',
      };
      G.playerField.deck = [secondCard, topCard]; // Deck pop is from end, so top card is at the end.

      const card8Ability: CardAbility = {
        id: 'card-8-played',
        timing: 'onPlayed',
        description: 'Look at top 2, place purple in sideline',
        actions: [
          {
            type: 'placeFromDeck',
            count: 1,
            destinationZone: 'sidelined',
            restrictions: { color: ['purple'] },
          },
        ],
      };

      const card8 = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-8',
        abilities: [card8Ability],
      };

      G.playerField.frontLine = [card8];

      // Trigger 'onPlayed'
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'card-8' });

      // Verification
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'purple-id')).toBe(true);
      expect(G.playerField.deck.length).toBe(1);
      expect(G.playerField.deck[0].gameCardId).toBe('yellow-id');
    });
  });

  describe('Card 9: Phase timing and Zone check', () => {
    it('should rest self and draw if opponent not sidelined', () => {
      const { G } = setupEffectTest();
      const card9Ability: CardAbility = {
        id: 'card-9-eota',
        timing: 'onAttackEnd',
        description: 'If no opponent sidelined, rest self, draw 1',
        conditions: [
          {
            type: 'historyCheck',
            value: 'noOpponentSidelinedThisTurn',
          },
        ],
        actions: [
          { type: 'switchState', target: 'self', state: 'resting' },
          { type: 'draw', count: 1 },
        ],
      };
      const card9: Card = {
        ...createTestCard({ color: 'blue' }),
        gameCardId: 'card-9',
        abilities: [card9Ability],
      };

      G.playerField.frontLine = [card9];
      G.turnHistory.opponentSidelinedThisTurn = false;

      const initialHand = G.playerField.hand.length;
      resolveEffect(G, card9Ability, 'card-9', '0');

      expect(card9.restForDuration).toBe(1);
      expect(G.playerField.hand.length).toBe(initialHand + 1);
    });

    it('When Played: If on energy line, active self', () => {
      const { G } = setupEffectTest();
      const card9Ability: CardAbility = {
        id: 'card-9-played',
        timing: 'onPlayed',
        description: 'If on energy line, move card from hand to sideline to active self',
        conditions: [{ type: 'zoneCheck', value: 'energyLine' }],
        cost: { placeFromHandToSideline: true },
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      };
      const card9: Card = {
        ...createTestCard({ color: 'blue' }),
        gameCardId: 'card-9',
        restForDuration: 1,
        abilities: [card9Ability],
      };

      G.playerField.energyLine = [card9];
      resolveEffect(G, card9Ability, 'card-9', '0');
      expect(card9.restForDuration).toBe(0);
    });
  });

  describe('Card 10 & 11: Replacement and Trigger', () => {
    it('should move opponent character to energy line instead of sideline', () => {
      const { G } = setupEffectTest();
      // This character has a "During Your Turn" passive
      const card10: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'card-10',
        abilities: [
          {
            id: 'card-10-played',
            timing: 'onPlayed',
            description: 'When Played: Move opponent card from front line to energy line',
            actions: [
              {
                type: 'moveToZone',
                target: 'choice',
                destinationZone: 'energyLine',
                chosenTargets: ['opp-card'],
              },
            ],
          },
          {
            id: 'card-10-passive',
            timing: 'duringYourTurn',
            description: 'Opponent characters move to energy line instead of sideline',
            actions: [{ type: 'replacementEffect', effectType: 'sidelinedToEnergyLine' }],
          },
        ],
      };

      G.playerField.frontLine = [card10];

      const opponentCard = { ...createTestCard({ color: 'blue' }), gameCardId: 'opp-card' };
      G.playerTwoField.frontLine = [opponentCard];

      // 1. Trigger the When Played effect
      const playedAbility = card10.abilities?.find((a) => a.timing === 'onPlayed');
      if (!playedAbility) throw new Error('Ability not found');
      resolveEffect(G, playedAbility, 'card-10', '0');
      expect(G.playerTwoField.energyLine.some((c) => c?.gameCardId === 'opp-card')).toBe(true);
      expect(G.playerTwoField.frontLine.length).toBe(0);

      // Move it back to frontline for passive test
      G.playerTwoField.frontLine = [opponentCard];
      G.playerTwoField.energyLine = [];

      // 2. Trigger the passive (adds replacement effect to G.effects)
      triggerAbilities(G, 'duringYourTurn', { playerId: '0' });

      // 2. Try to sideline the opponent card
      moveCard(G, 'opp-card', 'sidelined');

      // 3. Verify it's in the energy line, NOT the sideline
      expect(G.playerTwoField.energyLine.some((c) => c?.gameCardId === 'opp-card')).toBe(true);
      expect(G.playerTwoField.sidelined.some((c) => c?.gameCardId === 'opp-card')).toBe(false);
    });

    it('Card 11: onAttack, OPT, pay hand to active', () => {
      const { G } = setupEffectTest();
      const card11Ability: CardAbility = {
        id: 'card-11-attack',
        oncePerTurn: true,
        timing: 'onAttack',
        description: 'Once Per Turn: Place card from hand to sideline to active self',
        cost: { placeFromHandToSideline: true },
        actions: [{ type: 'switchState', target: 'self', state: 'active' }],
      };
      const card11: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'card-11',
        restForDuration: 1,
        abilities: [
          {
            id: 'card-11-played',
            timing: 'onPlayed',
            description: 'When Played: Draw 1',
            actions: [{ type: 'draw', count: 1 }],
          },
          card11Ability,
        ],
      };

      G.playerField.frontLine = [card11];
      G.playerField.hand = [{ ...createTestCard({ color: 'red' }), gameCardId: 'cost-card' }];
      const initialHand = G.playerField.hand.length;

      // 1. Trigger When Played
      const playedAbility = card11.abilities?.find((a) => a.timing === 'onPlayed');
      if (!playedAbility) throw new Error('Ability not found');
      resolveEffect(G, playedAbility, 'card-11', '0');
      expect(G.playerField.hand.length).toBe(initialHand + 1);

      // 2. Trigger onAttack first time
      resolveEffect(G, card11Ability, 'card-11', '0');
      expect(card11.restForDuration).toBe(0);
      expect(G.playerField.hand.length).toBe(initialHand);
      expect(G.playerField.sidelined.length).toBe(1);

      // 2. Try triggering second time (OPT should block)
      card11.restForDuration = 1; // Manually rest it
      G.playerField.hand = [{ ...createTestCard({ color: 'red' }), gameCardId: 'cost-card-2' }];
      resolveEffect(G, card11Ability, 'card-11', '0');

      expect(card11.restForDuration).toBe(1); // Should NOT have switched to active
      expect(G.playerField.hand.length).toBe(1); // Hand should remain
    });
  });

  describe('Card 12: Complex Main effect', () => {
    it('should sideline from sideline and suppress OWN passive to allow sidelining opponent', () => {
      const { G } = setupEffectTest();

      // 1. Setup Card 11 (Passive) for P0
      const card11: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'card-11',
        abilities: [
          {
            id: 'card-11-passive',
            timing: 'duringYourTurn',
            description: 'Opponent characters move to energy line instead of sideline',
            actions: [{ type: 'replacementEffect', effectType: 'sidelinedToEnergyLine' }],
          },
        ],
      };
      G.playerField.frontLine = [card11];

      // 2. Setup opponent card for P1
      const oppCard = { ...createTestCard({ color: 'blue' }), gameCardId: 'opp-card' };
      G.playerTwoField.frontLine = [oppCard];

      // 3. Setup Card 12 for P0
      const costCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'cost-sideline' };
      G.playerField.sidelined = [costCard];

      const card12Ability: CardAbility = {
        id: 'card-12-main',
        timing: 'activateMain',
        description: 'Remove card from sideline: Suppress Card 11',
        cost: { removeFromSidelineToRemoval: true },
        actions: [{ type: 'suppressAbilities', target: 'choice', chosenTargets: ['card-11'] }],
      };

      // 4. Initial state: Card 11 active
      triggerAbilities(G, 'duringYourTurn', { playerId: '0' });
      moveCard(G, 'opp-card', 'sidelined');
      expect(G.playerTwoField.energyLine).toContain(oppCard);
      expect(G.playerTwoField.sidelined).not.toContain(oppCard);

      // Move it back for the next test
      G.playerTwoField.energyLine = [];
      G.playerTwoField.frontLine = [oppCard];

      // 5. Activate Card 12 to suppress Card 11
      resolveEffect(G, card12Ability, 'card-12', '0');
      expect(isAbilitySuppressed(card11, 'duringYourTurn', G)).toBe(true);

      // 6. Verify we can now sideline the opponent
      moveCard(G, 'opp-card', 'sidelined');
      expect(G.playerTwoField.sidelined).toContain(oppCard);
      expect(G.playerTwoField.energyLine).not.toContain(oppCard);
    });
  });

  describe('Raid Conditions', () => {
    it('should NOT trigger ability if card is NOT raided', () => {
      const { G } = setupEffectTest();

      const card: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'raid-card-1',
        isRaided: false,
        abilities: [
          {
            id: 'raid-ability-1',
            timing: 'onPlayed',
            description: 'If raided, gain 1000 BP',
            conditions: [{ type: 'isRaided' }],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      };

      G.playerField.frontLine = [card];

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'raid-card-1' });

      expect(resolvedBpDelta(G, card)).toBe(0);
    });

    it('should trigger ability if card IS raided', () => {
      const { G } = setupEffectTest();

      const card: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'raid-card-2',
        isRaided: true,
        abilities: [
          {
            id: 'raid-ability-2',
            timing: 'onPlayed',
            description: 'If raided, gain 1000 BP',
            conditions: [{ type: 'isRaided' }],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      };

      G.playerField.frontLine = [card];

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'raid-card-2' });

      expect(resolvedBpDelta(G, card)).toBe(1000);
    });

    it('should trigger ability if card IS NOT raided checks for false', () => {
      const { G } = setupEffectTest();

      const card: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'raid-card-3',
        isRaided: false,
        abilities: [
          {
            id: 'raid-ability-3',
            timing: 'onPlayed',
            description: 'If not raided, gain 1000 BP',
            conditions: [{ type: 'isRaided', value: false }],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      };

      G.playerField.frontLine = [card];

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'raid-card-3' });

      expect(resolvedBpDelta(G, card)).toBe(1000);
    });
  });

  describe('Cards Under Conditions', () => {
    it('should require a hidden card under the source when visibility is restricted', () => {
      const { G } = setupEffectTest();

      const card: Card = {
        ...createTestCard({ color: 'red' }),
        gameCardId: 'cards-under-source',
        cardsUnder: [
          {
            ...createTestCard({ color: 'red' }),
            gameCardId: 'public-raid-base',
            visibility: 'public',
          },
        ],
        abilities: [
          {
            id: 'cards-under-hidden-condition',
            timing: 'onPlayed',
            description: 'If this card has a face-down card under it, it gets +1000 BP.',
            conditions: [
              {
                type: 'cardsUnderCount',
                operator: '>=',
                value: 1,
                restrictions: { visibility: 'hidden' },
              },
            ],
            actions: [{ type: 'modifyBP', target: 'self', amount: 1000 }],
          },
        ],
      };

      G.playerField.frontLine = [card];

      triggerAbilities(G, 'onPlayed', {
        playerId: '0',
        sourceCardId: 'cards-under-source',
      });
      expect(resolvedBpDelta(G, card)).toBe(0);

      card.cardsUnder?.push({
        ...createTestCard({ color: 'red' }),
        gameCardId: 'private-under-card',
        visibility: 'private',
      });

      triggerAbilities(G, 'onPlayed', {
        playerId: '0',
        sourceCardId: 'cards-under-source',
      });
      expect(resolvedBpDelta(G, card)).toBe(1000);
    });
  });

  describe('Card 5: Choice Target (Front and Energy Lines)', () => {
    it('should include all cards on front and energy lines as valid targets', () => {
      const { G } = setupEffectTest();

      // Setup field with cards in both lines
      const f1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'f1' };
      const f2 = { ...createTestCard({ color: 'purple' }), gameCardId: 'f2' };
      const e1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'e1' };
      const e2 = { ...createTestCard({ color: 'purple' }), gameCardId: 'e2' };

      G.playerField.frontLine = [f1, f2];
      G.playerField.energyLine = [e1, e2];

      const card5Ability: CardAbility = {
        id: 'card-5-choice',
        timing: 'onPlayed',
        description: 'Choose a card on your field',
        actions: [{ type: 'switchState', target: 'choice', state: 'resting' }],
      };

      const card5 = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'card-5',
        abilities: [card5Ability],
      };

      // Add card 5 to front line to trigger onPlayed
      G.playerField.frontLine.push(card5);

      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'card-5' });

      expect(G.pendingAbilities.length).toBe(1);
      const pending = G.pendingAbilities[0];
      const validTargets = pending.ability.actions[0].validTargets;

      expect(validTargets).toBeDefined();
      // 2 initial front + 2 energy + card5 itself = 5
      expect(validTargets?.length).toBe(5);

      expect(validTargets).toContain('f1');
      expect(validTargets).toContain('f2');
      expect(validTargets).toContain('e1');
      expect(validTargets).toContain('e2');
      expect(validTargets).toContain('card-5');
    });
  });

  describe('Card 2: Multi-Selection (Sideline Any Number, Draw That Many)', () => {
    it('should sideline multiple chosen cards and draw exactly that many', () => {
      const { G } = setupEffectTest();

      // Setup field with several cards
      const f1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'f1' };
      const f2 = { ...createTestCard({ color: 'purple' }), gameCardId: 'f2' };
      const e1 = { ...createTestCard({ color: 'purple' }), gameCardId: 'e1' };
      G.playerField.frontLine = [f1, f2];
      G.playerField.energyLine = [e1];
      G.playerField.hand = []; // Start empty
      G.playerField.deck = [
        { ...createTestCard({ color: 'purple' }), gameCardId: 'd1' },
        { ...createTestCard({ color: 'purple' }), gameCardId: 'd2' },
        { ...createTestCard({ color: 'purple' }), gameCardId: 'd3' },
      ];

      const muzanAbility: CardAbility = {
        id: 'muzan-onplayed',
        timing: 'onPlayed',
        description: 'Sideline any number, draw that many',
        actions: [
          { type: 'sideline', target: 'choice' },
          { type: 'draw' }, // Implicitly use lastActionResultCount
        ],
      };

      const muzan = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'muzan',
        abilities: [muzanAbility],
      };

      G.playerField.frontLine.push(muzan);

      // Trigger
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'muzan' });

      expect(G.pendingAbilities.length).toBe(1);

      // Simulate UI selecting 2 cards: f1 and e1
      const pending = G.pendingAbilities[0];
      const abilityToResolve = { ...pending.ability };
      abilityToResolve.actions = abilityToResolve.actions.map((a) => {
        if ('target' in a && a.target === 'choice') {
          return { ...a, chosenTargets: ['f1', 'e1'] };
        }
        return a;
      });

      resolveEffect(G, abilityToResolve, 'muzan', '0');

      // Verify f1 and e1 are sidelined
      expect(G.playerField.frontLine).not.toContainEqual(f1);
      expect(G.playerField.energyLine).not.toContainEqual(e1);
      expect(G.playerField.sidelined).toContainEqual(f1);
      expect(G.playerField.sidelined).toContainEqual(e1);

      // Verify hand size is 2 (from draw)
      expect(G.playerField.hand.length).toBe(2);
      expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('d3');
      expect(G.playerField.hand.map((c) => c.gameCardId)).toContain('d2');
    });
  });

  describe('Optional Abilities', () => {
    it('should allow skipping an optional ability without executing actions', () => {
      const { G } = setupEffectTest();

      const optionalAbility: CardAbility = {
        id: 'optional-ability',
        timing: 'onPlayed',
        optional: true,
        description: 'You may draw 1 card',
        actions: [{ type: 'draw', count: 1 }],
      };

      const card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'optional-card',
        name: 'Optional Card', // Add name for clarity
        abilities: [optionalAbility],
      };

      G.playerField.frontLine = [card]; // Ensure it's the only card there
      G.playerField.deck = [{ ...createTestCard({ color: 'purple' }), gameCardId: 'd1' }];
      G.playerField.hand = [];

      // Trigger
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'optional-card' });

      expect(G.pendingAbilities.length).toBe(1);

      expect(skipPendingAbility(G)).toEqual({ skipped: true });
      expect(G.playerField.deck.map((c) => c.gameCardId)).toEqual(['d1']);
      expect(G.pendingAbilities.length).toBe(0);
      expect(G.playerField.hand.length).toBe(0); // No draw happened
    });
  });

  describe('Exclusive Ability Choices', () => {
    it('should pause for choice and execute selected branch', () => {
      const { G, ctx, events, log, random, playerID } = setupChoiceTest();

      const choiceCard: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'test-choice-card',
        name: 'Choice Card',
        cardNumber: 'test-choice-card',
        restForDuration: 0,
        abilities: [
          {
            id: 'test-choice-ability',
            timing: 'onPlayed',
            description: 'Choose one: Draw 1 or Sideline self',
            actions: [], // Empty actions, uses choices
            choices: [
              {
                id: 'choice-draw',
                description: 'Draw 1 card',
                actions: [{ type: 'draw', count: 1 }],
              },
              {
                id: 'choice-sideline',
                description: 'Sideline this unit',
                actions: [{ type: 'sideline', target: 'self' }],
              },
            ],
          },
        ],
      };

      G.playerField.frontLine = [choiceCard];
      const initialHandSize = G.playerField.hand.length;

      // 1. Trigger the ability
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'test-choice-card' });

      // 2. Start resolution
      const resolveNextAbility = resolveAbilitiesStage.moves?.resolveNextAbility;
      if (typeof resolveNextAbility === 'function') {
        const args: MoveArgs = { G, events, ctx, log, random, playerID };
        resolveNextAbility(
          args,
          getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
        );
      }

      // 3. Verify it paused for choice
      expect(G.stage).toBe('pickAbilityChoice');
      expect(G.activeResolution?.choices?.length).toBe(2);

      // 4. Simulate picking "Draw 1"
      const pickChoice = pickAbilityChoiceStage.moves?.pickChoice;
      if (typeof pickChoice === 'function') {
        pickChoice(
          { G, events, ctx, log, random, playerID } as unknown as MoveArgs,
          'choice-draw',
          getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
        );
      }

      // 5. Verify execution of "Draw 1"
      expect(G.playerField.hand.length).toBe(initialHandSize + 1);
      expect(G.playerField.frontLine).toContain(choiceCard);
      expect(G.stage).toBe('main');
    });

    it('should execute the second choice if selected', () => {
      const { G, ctx, events, log, random, playerID } = setupChoiceTest();

      const choiceCard: Card = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'test-choice-card-2',
        name: 'Choice Card 2',
        cardNumber: 'test-choice-card-2',
        restForDuration: 0,
        abilities: [
          {
            id: 'test-choice-ability-2',
            timing: 'onPlayed',
            description: 'Choose one: Draw 1 or Sideline self',
            actions: [],
            choices: [
              {
                id: 'choice-draw',
                description: 'Draw 1 card',
                actions: [{ type: 'draw', count: 1 }],
              },
              {
                id: 'choice-sideline',
                description: 'Sideline this unit',
                actions: [{ type: 'sideline', target: 'self' }],
              },
            ],
          },
        ],
      };

      G.playerField.frontLine = [choiceCard];

      // 1. Trigger and start resolution
      triggerAbilities(G, 'onPlayed', { playerId: '0', sourceCardId: 'test-choice-card-2' });
      const resolveNextAbility = resolveAbilitiesStage.moves?.resolveNextAbility;
      if (typeof resolveNextAbility === 'function') {
        resolveNextAbility(
          { G, events, ctx, log, random, playerID } as unknown as MoveArgs,
          getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
        );
      }

      const pickChoice = pickAbilityChoiceStage.moves?.pickChoice;
      if (typeof pickChoice === 'function') {
        pickChoice(
          { G, events, ctx, log, random, playerID } as unknown as MoveArgs,
          'choice-sideline',
          getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
        );
      }

      // 3. Verify execution of "Sideline self"
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'test-choice-card-2')).toBe(true);
      expect(G.playerField.frontLine).not.toContain(choiceCard);
    });
  });

  describe('Multi-Step Conditional Ability', () => {
    it('should sideline other, then sideline from deck, then gain BP if successful', () => {
      const { G } = setupEffectTest();

      const sourceCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'source-card',
        power: 1000,
      };
      const otherCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'other-card',
        type: 'character' as const,
      };
      const deckCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'deck-card' };

      G.playerField.frontLine = [sourceCard, otherCard];
      G.playerField.deck = [deckCard];

      const ability: CardAbility = {
        id: 'multi-step-test',
        timing: 'activateMain',
        description:
          'Sideline one other character on your field and place the top card of your deck into your sideline. If you do, this character gains 1000 BP until the end of the turn.',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            chosenTargets: ['other-card'], // Simulated selection
          },
          {
            type: 'placeFromDeck',
            count: 1,
            destinationZone: 'sidelined',
            executeIfCount: { operator: '==', value: 1 },
          },
          {
            type: 'modifyBP',
            target: 'self',
            amount: 1000,
            executeIfCount: { operator: '==', value: 1 },
          },
        ],
      };

      // Resolve the effect
      resolveEffect(G, ability, 'source-card', '0');

      // 1. Verify other-card is sidelined
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'other-card')).toBe(true);

      // 2. Verify deck-card is in sideline (Action 2 executed because Action 1 count was 1)
      expect(G.playerField.sidelined.some((c) => c.gameCardId === 'deck-card')).toBe(true);
      expect(G.playerField.deck.length).toBe(0);

      // 3. Verify BP gain (Action 3 executed because Action 2 count was 1)
      expect(resolvedBpDelta(G, sourceCard)).toBe(1000);
    });

    it('should NOT sideline from deck or gain BP if first action fails', () => {
      const { G } = setupEffectTest();

      const sourceCard = {
        ...createTestCard({ color: 'purple' }),
        gameCardId: 'source-card',
        power: 1000,
      };
      const deckCard = { ...createTestCard({ color: 'purple' }), gameCardId: 'deck-card' };

      G.playerField.frontLine = [sourceCard];
      G.playerField.deck = [deckCard];

      const ability: CardAbility = {
        id: 'multi-step-test-fail',
        timing: 'activateMain',
        description: '...',
        actions: [
          {
            type: 'sideline',
            target: 'choice',
            chosenTargets: [], // No targets chosen/available
          },
          {
            type: 'placeFromDeck',
            count: 1,
            destinationZone: 'sidelined',
            executeIfCount: { operator: '==', value: 1 },
          },
          {
            type: 'modifyBP',
            target: 'self',
            amount: 1000,
            executeIfCount: { operator: '==', value: 1 },
          },
        ],
      };

      // Resolve the effect
      resolveEffect(G, ability, 'source-card', '0');

      // 1. Verify sideline from deck did NOT happen
      expect(G.playerField.sidelined.length).toBe(0);
      expect(G.playerField.deck.length).toBe(1);

      // 2. Verify BP gain did NOT happen
      expect(resolvedBpDelta(G, sourceCard)).toBe(0);
    });
  });

  describe('Complex Ability Implementation - Sinon Buff', () => {
    it('should grant 2500 BP, conditional Snipe, and draw-on-win ability', () => {
      const { G } = setupEffectTest();

      // Ability from plan
      const buffAbility = {
        id: 'activate-sinon-complex-buff',
        timing: 'activateMain',
        description:
          'Choose one character on your field. It gains 2500 BP and "When this character attacks and wins a battle, draw a card" until the end of the turn. If the chosen character is <Sinon>, it also gains Snipe until the end of the turn.',
        actions: [
          { type: 'modifyBP', amount: 2500, target: 'choice' },
          {
            type: 'gainKeyword',
            keyword: 'snipe',
            target: 'choice',
            restrictions: { name: 'Sinon' },
          },
          {
            type: 'gainAbility',
            target: 'choice',
            grantedAbility: {
              id: 'granted-draw-on-win',
              timing: 'onAttackEnd',
              conditions: [{ type: 'battleResult', value: 'win' }],
              actions: [{ type: 'draw', count: 1 }],
            },
          },
        ],
      } satisfies CardAbility;

      const sourceCard = { ...createTestCard({ color: 'green' }), gameCardId: 'source-card' };
      const sinonTarget: Card = {
        ...createTestCard({ color: 'green' }),
        gameCardId: 'sinon-id',
        name: 'Sinon',
        tempAbilities: [] as CardAbility[],
      };
      const otherTarget = {
        ...createTestCard({ color: 'green' }),
        gameCardId: 'other-id',
        name: 'Other',
        tempAbilities: [],
      };

      G.playerField.energyLine = [sourceCard];
      G.playerField.frontLine = [sinonTarget, otherTarget];

      // 1. Buff Sinon (Simulate interactive selection)
      const buffActions = buffAbility.actions.map((a) => ({ ...a, chosenTargets: ['sinon-id'] }));
      const sinonBuff = { ...buffAbility, actions: buffActions };

      resolveEffect(G, sinonBuff, 'source-card', '0');

      expect(resolvedBpDelta(G, sinonTarget)).toBe(2500);
      expect(getEffectiveMergedKeywordValue(sinonTarget, 'snipe', G, '0')).toBe(1);
      expect(getGrantedAbilities(sinonTarget, G)).toHaveLength(1);
      expect(getGrantedAbilities(sinonTarget, G)[0]?.id).toBe('granted-draw-on-win');

      // 2. Buff Other
      const otherBuffActions = buffAbility.actions.map((a) => ({
        ...a,
        chosenTargets: ['other-id'],
      }));
      const otherBuff = { ...buffAbility, id: 'buff-other', actions: otherBuffActions };

      resolveEffect(G, otherBuff, 'source-card', '0');

      expect(resolvedBpDelta(G, otherTarget)).toBe(2500);
      expect(getEffectiveMergedKeywordValue(otherTarget, 'snipe', G, '0')).toBe(0);
      expect(getGrantedAbilities(otherTarget, G)).toHaveLength(1);

      // 3. Verify Draw on Win Trigger
      const initialHandSize = G.playerField.hand.length;

      // Simulate win
      const battleEvent: GameEvent = {
        type: 'battleResolved',
        result: 'win',
        attackerId: 'sinon-id',
        blockerId: 'opp-1',
        playerId: '0',
      };
      G.turnHistory.events.push(battleEvent);

      triggerAbilities(G, 'onAttackEnd', { playerId: '0', sourceCardId: 'sinon-id' });

      expect(G.playerField.hand.length).toBe(initialHandSize + 1);
    });
  });

  describe('Card restriction action matching', () => {
    it('offers Raid characters or characters with at least 2 AP from a looked-card window', () => {
      const G = createTestGameState();
      const raidCharacter = createTestCard({
        gameCardId: 'raid-character',
        apCost: 1,
        abilities: [
          {
            id: 'raid-character-trigger',
            timing: 'onTrigger',
            triggerType: 'raid',
            actions: [],
          },
        ],
      });
      const highApCharacter = createTestCard({
        gameCardId: 'high-ap-character',
        apCost: 2,
      });
      const lowApCharacter = createTestCard({
        gameCardId: 'low-ap-character',
        apCost: 1,
      });
      const highApEvent = createTestCard({
        gameCardId: 'high-ap-event',
        type: 'event',
        apCost: 2,
      });
      const ability: CardAbility = {
        id: 'raid-or-ap-search',
        timing: 'onPlayed',
        actions: [
          {
            type: 'moveLookedCards',
            lookId: 'look-1',
            destination: 'hand',
            selectionMin: 0,
            selectionMax: 1,
            restrictions: {
              type: 'character',
              anyOf: [{ hasTriggerType: 'raid' }, { apMin: 2 }],
            },
          },
        ],
      };

      G.pendingAbilities = [{ playerId: '0', sourceCardId: 'source', ability }];
      G.activeResolution = {
        phase: 'ITERATING_ACTIONS',
        playerId: '0',
        sourceCardId: 'source',
        ability,
        actionIndex: 0,
        activeDeckWindowId: 'look-1',
        deckWindows: {
          'look-1': {
            lookId: 'look-1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [raidCharacter, highApCharacter, lowApCharacter, highApEvent],
            exposedCardIds: [
              'raid-character',
              'high-ap-character',
              'low-ap-character',
              'high-ap-event',
            ],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [
              'raid-character',
              'high-ap-character',
              'low-ap-character',
              'high-ap-event',
            ],
            orderedBucketResults: [],
          },
        },
      };

      const result = resolvePendingAbilityQueue(G, '0', 1);

      expect(result).toEqual({
        status: 'WAITING_FOR_INPUT',
        stage: 'orderDeckCards',
        playerId: '0',
      });
      expect(G.activeResolution?.validTargets).toEqual(['raid-character', 'high-ap-character']);
    });
  });

  describe('anyOf ConditionType', () => {
    it('passes when at least one sub-condition is true', () => {
      const G = createTestGameState();
      const char = createTestCard({ gameCardId: 'c1', type: 'character', power: 4000 });
      G.playerField.sidelined = [char, char, char, char]; // 4 chars >= 4000 BP

      const ability: CardAbility = {
        id: 'anyof-test-pass',
        timing: 'activateMain',
        actions: [{ type: 'draw', count: 1 }],
        conditions: [
          {
            type: 'anyOf',
            conditions: [
              {
                type: 'sidelineCount',
                operator: '>=',
                value: 4,
                restrictions: { type: 'character', bpMin: 4000 },
              },
              { type: 'sidelineCount', operator: '>=', value: 4, restrictions: { type: 'event' } },
            ],
          },
        ],
      };

      const handBefore = G.playerField.hand.length;
      resolveEffect(G, ability, 'source', '0');
      expect(G.playerField.hand.length).toBe(handBefore + 1);
    });

    it('fails when all sub-conditions are false', () => {
      const G = createTestGameState();
      G.playerField.sidelined = []; // nothing in sideline

      const ability: CardAbility = {
        id: 'anyof-test-fail',
        timing: 'activateMain',
        actions: [{ type: 'draw', count: 1 }],
        conditions: [
          {
            type: 'anyOf',
            conditions: [
              {
                type: 'sidelineCount',
                operator: '>=',
                value: 4,
                restrictions: { type: 'character', bpMin: 4000 },
              },
              { type: 'sidelineCount', operator: '>=', value: 4, restrictions: { type: 'event' } },
            ],
          },
        ],
      };

      const handBefore = G.playerField.hand.length;
      resolveEffect(G, ability, 'source', '0');
      expect(G.playerField.hand.length).toBe(handBefore); // draw did not execute
    });

    it('fails when conditions array is empty', () => {
      const G = createTestGameState();

      const ability: CardAbility = {
        id: 'anyof-test-empty',
        timing: 'activateMain',
        actions: [{ type: 'draw', count: 1 }],
        conditions: [
          {
            type: 'anyOf',
            conditions: [],
          },
        ],
      };

      const handBefore = G.playerField.hand.length;
      resolveEffect(G, ability, 'source', '0');
      expect(G.playerField.hand.length).toBe(handBefore); // empty anyOf = false
    });
  });

  describe('aggregateCount ConditionType', () => {
    it('sums independently restricted field cards and under-cards before executing an action', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 1000 });
      const nenBeast = createTestCard({ gameCardId: 'nen-beast', affinities: 'Nen Beast' });
      const parent = createTestCard({
        gameCardId: 'parent',
        cardsUnder: [createTestCard({ gameCardId: 'hidden-under', visibility: 'private' })],
      });

      G.playerField.frontLine = [source, nenBeast, parent];

      executeActions(
        G,
        [
          {
            type: 'modifyBP',
            target: 'self',
            amount: 1000,
            conditions: [
              {
                type: 'aggregateCount',
                operator: '>=',
                value: 2,
                sources: [
                  {
                    source: 'fieldCount',
                    targetField: 'self',
                    zones: ['frontLine', 'energyLine'],
                    restrictions: { affinity: 'Nen Beast' },
                  },
                  {
                    source: 'underCardAggregate',
                    targetField: 'self',
                    parentZones: ['frontLine'],
                    parentRestrictions: { type: 'character' },
                    underCardRestrictions: { visibility: 'hidden' },
                  },
                ],
              },
            ],
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(resolvedBpDelta(G, source)).toBe(1000);
    });
  });

  describe('accumulatedValueCheck ConditionType', () => {
    it('uses required energy accumulated by a selected switchState action', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 4000 });
      const energy2 = createTestCard({
        gameCardId: 'energy-2',
        requiredEnergy: 2,
        restForDuration: 0,
      });
      const energy3 = createTestCard({
        gameCardId: 'energy-3',
        requiredEnergy: 3,
        restForDuration: 0,
      });

      G.playerField.frontLine = [source];
      G.playerField.energyLine = [energy2, energy3];

      executeActions(
        G,
        [
          {
            type: 'switchState',
            target: 'choice',
            state: 'resting',
            chosenTargets: ['energy-2', 'energy-3'],
          },
          {
            type: 'modifyBP',
            target: 'self',
            amount: 3000,
            conditions: [
              {
                type: 'accumulatedValueCheck',
                property: 'energySum',
                operator: '>=',
                value: 4,
              },
            ],
          },
        ],
        source.gameCardId,
        '0',
        0,
        { playerId: '0' },
      );

      expect(energy2.restForDuration).toBe(1);
      expect(energy3.restForDuration).toBe(1);
      expect(resolvedBpDelta(G, source)).toBe(3000);
    });
  });

  describe('lineMovementEvent ConditionType', () => {
    it('matches the current line movement event by owner, phase, zones, and moved-card restrictions', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 1000 });
      const moved = createTestCard({
        gameCardId: 'moved',
        type: 'character',
        color: 'blue',
        power: 2000,
      });
      G.playerField.frontLine = [source];
      G.playerField.energyLine = [moved];

      executeActions(
        G,
        [
          {
            type: 'modifyBP',
            target: 'self',
            amount: 1000,
            duration: 'turn',
            conditions: [
              {
                type: 'lineMovementEvent',
                targetField: 'self',
                from: 'energyLine',
                to: 'frontLine',
                phase: 'attack',
                restrictions: { type: 'character', color: ['blue'] },
              },
            ],
          },
        ],
        source.gameCardId,
        '0',
        0,
        {
          playerId: '0',
          turnPlayerId: '0',
          triggeringCardId: moved.gameCardId,
          previousZone: 'energyLine',
          destinationZone: 'frontLine',
          phase: 'attack',
          previousPlayerId: '0',
        },
      );

      expect(resolvedBpDelta(G, source)).toBe(1000);
    });

    it('rejects line movement events from the wrong phase', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 1000 });
      const moved = createTestCard({ gameCardId: 'moved', type: 'character', color: 'blue' });
      G.playerField.frontLine = [source, moved];

      executeActions(
        G,
        [
          {
            type: 'modifyBP',
            target: 'self',
            amount: 1000,
            duration: 'turn',
            conditions: [
              {
                type: 'lineMovementEvent',
                targetField: 'self',
                phase: 'attack',
              },
            ],
          },
        ],
        source.gameCardId,
        '0',
        0,
        {
          playerId: '0',
          turnPlayerId: '0',
          triggeringCardId: moved.gameCardId,
          previousZone: 'frontLine',
          destinationZone: 'energyLine',
          phase: 'main',
          previousPlayerId: '0',
        },
      );

      expect(resolvedBpDelta(G, source)).toBe(0);
    });
  });

  describe('savedResultCount ConditionType', () => {
    it('counts saved result cards after applying optional restrictions', () => {
      const G = createTestGameState();
      const source = createTestCard({ gameCardId: 'source', power: 1000 });
      const todo = createTestCard({
        gameCardId: 'todo-result',
        name: 'Aoi Todo',
        type: 'character',
      });
      const ally = createTestCard({
        gameCardId: 'ally-result',
        name: 'Ally',
        type: 'character',
      });

      G.playerField.frontLine = [source, todo, ally];
      G.activeResolution = {
        sourceCardId: source.gameCardId,
        playerId: '0',
        savedActionResults: {
          chosenCards: ['todo-result', 'ally-result'],
        },
      };

      executeActions(
        G,
        [
          {
            type: 'gainKeyword',
            target: 'savedResult',
            resultKey: 'chosenCards',
            keyword: 'impact',
            restrictions: { name: 'Aoi Todo' },
            conditions: [
              {
                type: 'savedResultCount',
                resultKey: 'chosenCards',
                operator: '>=',
                value: 2,
                restrictions: { type: 'character' },
              },
            ],
          },
        ],
        source.gameCardId,
        '0',
      );

      expect(getEffectiveMergedKeywordValue(todo, 'impact', G, '0')).toBe(1);
      expect(getEffectiveMergedKeywordValue(ally, 'impact', G, '0')).toBe(0);
    });
  });
});
