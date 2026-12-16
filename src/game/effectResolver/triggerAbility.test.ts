import { resolvedBpDelta } from '../attributes/resolvedFieldAttributes';
import { GameState, getActiveResolutionDecisionToken } from '@core-types';
import { describe, expect, it, vi } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { triggerAbilities } from '../effectResolver';
import { handleResolutionResult } from '../stages/ability.utils';
import { resolvePendingAbilityQueue } from '../effectResolver';
import { pickTargetMoves, abilityMoves } from '../stages/ability';
import { orchestration as abilityOrchestration } from '../moves/ability';
import {
  createOnTriggerDrawAbility,
  createOnTriggerActiveAbility,
  createOnTriggerGetAbility,
  createOnTriggerColorAbility,
  createOnTriggerFinalAbility,
  createOnTriggerSpecialAbility,
} from '../abilities';
import {
  createTestGameState,
  createTestCard,
  createTestCtx,
  createTestEvents,
} from '../test/factories';
import { Ctx } from 'boardgame.io';

function setupTriggerTest() {
  const G = createTestGameState();

  const playerCard = createTestCard({ color: 'yellow' });
  const enemyCard = createTestCard({ color: 'blue' });
  G.playerField.frontLine = [playerCard];
  G.playerTwoField.frontLine = [enemyCard];

  const ctx = createTestCtx({ currentPlayer: '0', playOrder: ['0', '1'], activePlayers: {} });
  const events = createTestEvents({
    setActivePlayers: vi.fn().mockImplementation((val: Ctx['activePlayers']) => {
      ctx.activePlayers = val;
    }),
    setStage: vi.fn().mockImplementation((val: GameState['stage']) => {
      G.stage = val;
    }),
  });

  return { G, ctx, events, playerCard, enemyCard };
}

function useQueuedLifeTrigger(G: GameState, playerId: string): void {
  expect(resolvePendingAbilityQueue(G, playerId)).toMatchObject({ stage: 'resolveAbilities' });
  expect(
    abilityOrchestration.resolveNextAbility(G, playerId, G.activeResolution?.resolutionDecision),
  ).toMatchObject({ status: 'COMPLETE' });
}

describe('Trigger Abilities (New System)', () => {
  it('spends an explicit attack-end swap only when its partner is confirmed', () => {
    const { G, ctx, events, playerCard } = setupTriggerTest();
    const source = createTestCard({ color: 'yellow' });
    const abilityId = 'attack-end-swap';
    G.playerField.energyLine = [source];
    G.pendingAbilities = [
      {
        playerId: '0',
        sourceCardId: source.gameCardId,
        ability: {
          id: abilityId,
          timing: 'onAttackEnd',
          optional: true,
          oncePerTurn: true,
          confirmOptionalBeforeActions: true,
          actions: [
            {
              type: 'swap',
              target: 'choice',
              restrictions: {
                targetField: 'self',
                zones: ['frontLine'],
                minSelection: 1,
                maxSelection: 1,
              },
            },
          ],
        },
      },
    ];

    const offer = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: offer });
    expect(G.stage).toBe('resolveAbilities');

    abilityMoves.resolveNextAbility(
      { G, ctx, events },
      getActiveResolutionDecisionToken(G.activeResolution, 'resolveAbilities'),
    );
    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.validTargets).toEqual([playerCard.gameCardId]);
    expect(G.turnHistory.usedAbilities).toEqual([]);

    const pickDecision = getActiveResolutionDecisionToken(G.activeResolution, 'pickAbilityTarget');
    expect(
      pickTargetMoves.pickAbilityTarget({ G }, playerCard.gameCardId, pickDecision),
    ).toBeUndefined();
    expect(G.turnHistory.usedAbilities).toEqual([]);
    expect(
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, 'pickAbilityTarget'),
      ),
    ).toBeUndefined();

    expect(G.turnHistory.usedAbilities).toEqual([abilityId]);
    expect(G.playerField.frontLine[0]?.gameCardId).toBe(source.gameCardId);
    expect(G.playerField.energyLine[0]?.gameCardId).toBe(playerCard.gameCardId);
  });

  it('should trigger and resolve a draw trigger', () => {
    const { G } = setupTriggerTest();
    const drawCard = createTestCard({ color: 'yellow' });
    drawCard.abilities = [createOnTriggerDrawAbility(drawCard.gameCardId)];
    G.playerField.life = [drawCard];

    const initialHandSize = G.playerField.hand.length;

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: drawCard.gameCardId }, [
      drawCard,
    ]);
    useQueuedLifeTrigger(G, '0');

    expect(G.playerField.hand.length).toBe(initialHandSize + 1);
  });

  it('requires an allied character for an Active trigger and grants it +3000 BP', () => {
    const { G, ctx, events, playerCard } = setupTriggerTest();
    playerCard.restForDuration = 1;
    const site = createTestCard({ type: 'site', restForDuration: 1 });
    G.playerField.energyLine = [site];

    const activeCard = createTestCard({ color: 'yellow' });
    activeCard.abilities = [createOnTriggerActiveAbility(activeCard.gameCardId)];
    G.playerField.life = [activeCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: activeCard.gameCardId }, [
      activeCard,
    ]);

    // Needs choice
    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).toBe('pickAbilityTarget');

    expect(G.activeResolution?.validTargets).toEqual([playerCard.gameCardId]);
    const decision = getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? '');
    expect(pickTargetMoves.confirmAbilityTargets({ G, ctx, events }, decision)).toBe(INVALID_MOVE);

    // Execute action
    G.activeResolution!.targets = [playerCard.gameCardId];
    pickTargetMoves.confirmAbilityTargets({ G, ctx, events }, decision);

    expect(playerCard.restForDuration).toBe(0);
    expect(resolvedBpDelta(G, playerCard)).toBe(3000);
  });

  it('should trigger and resolve a Special trigger (Sideline)', () => {
    const { G, ctx, events, enemyCard } = setupTriggerTest();

    const specialCard = createTestCard({ color: 'purple' });
    specialCard.abilities = [createOnTriggerSpecialAbility(specialCard.gameCardId)];
    G.playerField.life = [specialCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: specialCard.gameCardId }, [
      specialCard,
    ]);

    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });
    expect(G.stage).toBe('pickAbilityTarget');
    expect(G.activeResolution?.validTargets).toContain(enemyCard.gameCardId);

    G.activeResolution!.targets = [enemyCard.gameCardId];
    pickTargetMoves.confirmAbilityTargets(
      { G, ctx, events },
      getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
    );

    expect(G.playerTwoField.frontLine).not.toContain(enemyCard);
    expect(G.playerTwoField.sidelined).toContain(enemyCard);
  });

  it('should trigger and resolve a Get trigger (To Hand)', () => {
    const { G } = setupTriggerTest();

    const getCard = createTestCard({ color: 'yellow' });
    getCard.name = 'Link-Bot';
    getCard.abilities = [createOnTriggerGetAbility(getCard.gameCardId)];
    G.playerField.life = [getCard];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: getCard.gameCardId }, [
      getCard,
    ]);
    useQueuedLifeTrigger(G, '0');

    expect(G.playerField.hand).toContain(getCard);
    expect(G.playerField.life).not.toContain(getCard);
  });

  it('should preserve the public reveal when an onTrigger ability has no valid targets', () => {
    const { G, ctx, events } = setupTriggerTest();

    const specialCard = createTestCard({ color: 'purple', gameCardId: 'trigger-no-targets' });
    specialCard.abilities = [createOnTriggerSpecialAbility(specialCard.gameCardId)];
    G.playerField.life = [specialCard];
    G.playerTwoField.frontLine = [];

    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: specialCard.gameCardId }, [
      specialCard,
    ]);

    const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result: res });

    expect(res).toEqual({ status: 'COMPLETE', playerId: '0' });
    expect(G.stage).not.toBe('pickAbilityTarget');
    expect(G.publicReveals).toContainEqual(
      expect.objectContaining({
        cardId: specialCard.gameCardId,
        playerId: '0',
        reason: 'trigger',
        timing: 'onTrigger',
      }),
    );
    expect(G.lastPublicReveal).toEqual(
      expect.objectContaining({
        cardId: specialCard.gameCardId,
        playerId: '0',
        reason: 'trigger',
        timing: 'onTrigger',
      }),
    );
  });

  it('should trigger and resolve a Final trigger', () => {
    const { G } = setupTriggerTest();

    const finalCard = createTestCard({ color: 'red' });
    finalCard.abilities = [createOnTriggerFinalAbility(finalCard.gameCardId)];
    G.playerField.life = [finalCard];

    const topDeckCard = G.playerField.deck[G.playerField.deck.length - 1];

    G.playerField.life = [];
    G.resolution = [finalCard];
    triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: finalCard.gameCardId }, [
      finalCard,
    ]);
    useQueuedLifeTrigger(G, '0');

    expect(G.playerField.life).toContain(topDeckCard);
    expect(G.playerField.sidelined).not.toContain(topDeckCard);
    expect(G.playerField.sidelined).toContain(finalCard);
  });

  describe('Color Triggers', () => {
    it('should resolve Yellow Color Trigger (Rest)', () => {
      const { G, ctx, events, enemyCard } = setupTriggerTest();
      const triggerCard = createTestCard({ color: 'yellow' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'yellow')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      G.activeResolution!.targets = [enemyCard.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      expect(enemyCard.restForDuration).toBe(2);
    });

    it('should resolve Blue Color Trigger (Bounce)', () => {
      const { G, ctx, events, enemyCard } = setupTriggerTest();
      enemyCard.power = 3000;
      const triggerCard = createTestCard({ color: 'blue' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'blue')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      G.activeResolution!.targets = [enemyCard.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      expect(G.playerTwoField.frontLine).not.toContain(enemyCard);
      expect(G.playerTwoField.hand).toContain(enemyCard);
    });

    it('should resolve Red Color Trigger (Sideline)', () => {
      const { G, ctx, events, enemyCard } = setupTriggerTest();
      enemyCard.power = 2000;
      const triggerCard = createTestCard({ color: 'red' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'red')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      G.activeResolution!.targets = [enemyCard.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      expect(G.playerTwoField.frontLine).not.toContain(enemyCard);
      expect(G.playerTwoField.sidelined).toContain(enemyCard);
    });

    it('should resolve Green Color Trigger (Play from Hand)', () => {
      const { G, ctx, events } = setupTriggerTest();
      const unitInHand = createTestCard({ color: 'green' });
      unitInHand.requiredEnergy = 1;
      unitInHand.apCost = 1;
      G.playerField.hand = [unitInHand];

      const triggerCard = createTestCard({ color: 'green' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'green')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      expect(G.stage).toBe('pickAbilityTarget');
      G.activeResolution!.targets = [unitInHand.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      expect(G.pendingPlayCard).toBeDefined();
      expect(G.pendingPlayCard?.cardId).toBe(unitInHand.gameCardId);
    });

    it('should NOT allow playing a Green unit with requiredEnergy > 2', () => {
      const { G, ctx, events } = setupTriggerTest();
      // Total Isolation
      G.playerField.hand = [];
      G.playerField.deck = [];
      G.playerField.energyLine = [];
      G.playerField.frontLine = [];
      G.playerField.sidelined = [];
      G.playerField.life = [];
      G.playerTwoField.hand = [];
      G.playerTwoField.deck = [];
      G.playerTwoField.energyLine = [];
      G.playerTwoField.frontLine = [];
      G.playerTwoField.sidelined = [];
      G.playerTwoField.life = [];

      const unitInHand = createTestCard({ color: 'green' });
      unitInHand.requiredEnergy = 3; // > 2
      unitInHand.apCost = 1;
      G.playerField.hand = [unitInHand];

      const triggerCard = createTestCard({ color: 'green' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'green')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      // Should finish without picking target
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingPlayCard).toBeUndefined();
    });

    it('should resolve Purple Color Trigger (Play from Sidelined)', () => {
      const { G, ctx, events } = setupTriggerTest();
      const unitInHand = createTestCard({ color: 'purple' });
      unitInHand.requiredEnergy = 1;
      unitInHand.apCost = 1;
      G.playerField.sidelined = [unitInHand];

      const triggerCard = createTestCard({ color: 'purple' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'purple')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      expect(G.stage).toBe('pickAbilityTarget');
      G.activeResolution!.targets = [unitInHand.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      expect(G.pendingPlayCard).toBeUndefined();
      expect(G.playerField.frontLine.map((c) => c.gameCardId)).toContain(unitInHand.gameCardId);
    });

    it('should NOT allow playing a Purple unit with requiredEnergy > 2', () => {
      const { G, ctx, events } = setupTriggerTest();
      // Total Isolation
      G.playerField.hand = [];
      G.playerField.deck = [];
      G.playerField.energyLine = [];
      G.playerField.frontLine = [];
      G.playerField.sidelined = [];
      G.playerField.life = [];
      G.playerTwoField.hand = [];
      G.playerTwoField.deck = [];
      G.playerTwoField.energyLine = [];
      G.playerTwoField.frontLine = [];
      G.playerTwoField.sidelined = [];
      G.playerTwoField.life = [];

      const unitInSideline = createTestCard({ color: 'purple', requiredEnergy: 3, apCost: 1 });
      G.playerField.sidelined = [unitInSideline];

      const triggerCard = createTestCard({ color: 'purple' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'purple')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      // Should finish without picking target
      expect(G.stage).not.toBe('pickAbilityTarget');
      expect(G.pendingPlayCard).toBeUndefined();
    });
  });

  describe('onTrigger + onPlayed Interactions', () => {
    it('should trigger onPlayed ability when played via Green Trigger', () => {
      const { G, ctx, events } = setupTriggerTest();
      const unitInHand = createTestCard({ color: 'green' });
      unitInHand.requiredEnergy = 1;
      unitInHand.apCost = 1;
      unitInHand.abilities = [
        {
          id: 'on-played-nested',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        },
      ];
      G.playerField.hand = [unitInHand];
      G.playerTwoField.frontLine = [createTestCard({ color: 'yellow' })];
      G.playerField.deck.push(createTestCard({ color: 'yellow' }));

      const triggerCard = createTestCard({ color: 'green' });
      triggerCard.abilities = [createOnTriggerColorAbility(triggerCard.gameCardId, 'green')];

      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: triggerCard.gameCardId }, [
        triggerCard,
      ]);
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });

      G.activeResolution!.targets = [unitInHand.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      // Green trigger finishes, pendingAbilities is empty, but G.pendingPlayCard is set.
      // We need to call choosePlacement to finish playing and trigger OnPlayed.
      abilityMoves.choosePlacement(
        { G, ctx, events },
        'frontLine',
        G.pendingPlayCard?.resolutionDecision,
      );

      // Played 1 card, drew 1
      expect(G.playerField.hand.length).toBe(1);
    });

    it('should prioritize nested onPlayed abilities over pre-existing triggers in the queue', () => {
      const { G, ctx, events } = setupTriggerTest();

      // Setup: 2 triggers in the queue
      const trigger1 = createTestCard({ color: 'green' });
      trigger1.abilities = [createOnTriggerColorAbility(trigger1.gameCardId, 'green')];
      const trigger2 = createTestCard({ color: 'purple' });
      trigger2.abilities = [createOnTriggerSpecialAbility(trigger2.gameCardId)];

      const unitInHand = createTestCard({ color: 'green' });
      unitInHand.abilities = [
        {
          id: 'on-played-nested',
          timing: 'onPlayed',
          actions: [
            { type: 'sideline', target: 'opponentChoice', restrictions: { zones: ['frontLine'] } },
          ],
        },
      ];
      G.playerField.hand = [unitInHand];

      // Trigger both
      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: trigger1.gameCardId }, [
        trigger1,
      ]);
      triggerAbilities(G, 'onTrigger', { playerId: '0', sourceCardId: trigger2.gameCardId }, [
        trigger2,
      ]);

      expect(G.pendingAbilities.length).toBe(2);
      expect(G.pendingAbilities[0].sourceCardId).toBe(trigger1.gameCardId);
      expect(G.pendingAbilities[1].sourceCardId).toBe(trigger2.gameCardId);

      // Start resolving Trigger 1
      const res = resolvePendingAbilityQueue(G, ctx.currentPlayer);
      handleResolutionResult({ G, events, ctx, result: res });
      G.activeResolution!.targets = [unitInHand.gameCardId];
      pickTargetMoves.confirmAbilityTargets(
        { G, ctx, events },
        getActiveResolutionDecisionToken(G.activeResolution, G.stage ?? ''),
      );

      // Play the card
      abilityMoves.choosePlacement(
        { G, ctx, events },
        'frontLine',
        G.pendingPlayCard?.resolutionDecision,
      );

      // Now the queue should have: [on-played-nested, trigger2]
      // BECAUSE on-played-nested was inserted after trigger1 (the active one)
      expect(G.pendingAbilities.length).toBe(2);
      expect(G.pendingAbilities[0].ability.id).toBe('on-played-nested');
      expect(G.pendingAbilities[1].sourceCardId).toBe(trigger2.gameCardId);
    });
  });

  describe('Player 2 Symmetry', () => {
    it('should trigger and resolve a draw trigger for Player 2', () => {
      const { G } = setupTriggerTest();

      // Setup Player 2 card
      const drawCardP2 = createTestCard({ color: 'yellow' });
      drawCardP2.abilities = [createOnTriggerDrawAbility(drawCardP2.gameCardId)];
      G.playerTwoField.life = [drawCardP2];

      const initialHandSizeP2 = G.playerTwoField.hand.length;

      triggerAbilities(G, 'onTrigger', { playerId: '1', sourceCardId: drawCardP2.gameCardId }, [
        drawCardP2,
      ]);
      useQueuedLifeTrigger(G, '1');

      expect(G.playerTwoField.hand.length).toBe(initialHandSizeP2 + 1);
    });
  });
});
