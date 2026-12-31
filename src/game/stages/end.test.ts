import { describe, it, expect } from 'vitest';
import { processEndOfTurn, removeCardsFromHand } from '../moves/end';
import { endStage } from './end';
import { pickChoiceMoves, pickTargetMoves } from './ability';
import { createTestGameState } from '../test/factories';
import { createTestCtx, createTestEvents, TestMoveFn } from '../test/factories';
import { createTestCard, embeddedTestCard } from '../test/factories';
import { getActiveResolutionDecisionToken } from '@core-types';

describe('End Stage Logic', () => {
  const setupEndTest = () => {
    const gameState = createTestGameState();
    const ctx = createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
    });
    const events = createTestEvents();
    return { gameState, ctx, events };
  };

  describe('processEndOfTurn', () => {
    it("should reduce restForDuration only for the ending player's cards", () => {
      const { gameState } = setupEndTest();

      // Setup cards with rest duration - Create DISTINCT objects
      const createRestingCard = () => ({ ...gameState.playerField.hand[0], restForDuration: 2 });

      gameState.playerField.frontLine = [createRestingCard()];
      gameState.playerField.energyLine = [createRestingCard()];
      gameState.playerTwoField.frontLine = [createRestingCard()];
      gameState.playerTwoField.energyLine = [createRestingCard()];

      processEndOfTurn(gameState.playerField, gameState.playerTwoField);

      expect(gameState.playerField.frontLine[0].restForDuration).toBe(1);
      expect(gameState.playerField.energyLine[0].restForDuration).toBe(1);
      expect(gameState.playerTwoField.frontLine[0].restForDuration).toBe(2);
      expect(gameState.playerTwoField.energyLine[0].restForDuration).toBe(2);
    });

    it('should return true if hand size is <= 8', () => {
      const { gameState } = setupEndTest();
      gameState.playerField.hand = new Array(7).fill(gameState.playerField.deck[0]);

      const result = processEndOfTurn(gameState.playerField, gameState.playerTwoField);

      expect(result).toBe(true);
    });

    it('should return false if hand size is > 8', () => {
      const { gameState } = setupEndTest();
      gameState.playerField.hand = new Array(9).fill(gameState.playerField.deck[0]);

      const result = processEndOfTurn(gameState.playerField, gameState.playerTwoField);

      expect(result).toBe(false);
    });
  });

  describe('removeCardsFromHand', () => {
    it('should remove cards until hand size is 8', () => {
      const { gameState } = setupEndTest();
      gameState.playerField.hand = new Array(10).fill(gameState.playerField.deck[0]);

      removeCardsFromHand(gameState.playerField);

      expect(gameState.playerField.hand.length).toBe(8);
      expect(gameState.playerField.removal.length).toBe(2);
    });
  });

  describe('endStage.moves.endTurn', () => {
    const makeOptionalReadyCard = (id: string, restForDuration = 1) =>
      createTestCard({
        gameCardId: id,
        restForDuration,
        abilities: [
          {
            id: `${id}-optional-ready`,
            timing: 'continuous',
            optionalReadyAtEndPhase: true,
            conditions: [{ type: 'duringYourTurn' }],
            actions: [],
          } as never,
        ],
      });

    it('offers a native Ready/Keep choice before ending for counter-1 Lin cards', () => {
      const { gameState, ctx, events } = setupEndTest();
      const card = makeOptionalReadyCard('lin-ready');
      gameState.playerField.frontLine = [card];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      expect(gameState.stage).toBe('pickAbilityChoice');
      expect(gameState.postResolutionAction).toMatchObject({
        type: 'endTurn',
        status: 'resolvingReadyChoices',
        resolvingReadyChoices: { cardIds: ['lin-ready'], cursor: 0, activeCardId: 'lin-ready' },
      });
      expect(gameState.activeResolution?.choices?.map((choice) => choice.id)).toEqual([
        'lin-ready:ready',
        'lin-ready:keep',
      ]);

      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-ready:ready',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(card.restForDuration).toBe(0);
      expect(events.endTurn).toHaveBeenCalledTimes(1);
      expect(gameState.postResolutionAction).toBeUndefined();
    });

    it('keeps the card resting when the mandatory choice selects Keep resting', () => {
      const { gameState, ctx, events } = setupEndTest();
      const card = makeOptionalReadyCard('lin-keep');
      gameState.playerField.energyLine = [card];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');
      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-keep:keep',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(card.restForDuration).toBe(1);
      expect(events.endTurn).toHaveBeenCalledTimes(1);
    });

    it('does not prompt for cards whose ordinary counter is not reaching active', () => {
      const { gameState, ctx, events } = setupEndTest();
      const card = makeOptionalReadyCard('lin-frozen', 2);
      gameState.playerField.frontLine = [card];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      expect(card.restForDuration).toBe(1);
      expect(gameState.stage).not.toBe('pickAbilityChoice');
      expect(events.endTurn).toHaveBeenCalledTimes(1);
    });

    it('skips a deferred card that leaves the field before its choice resolves', () => {
      const { gameState, ctx, events } = setupEndTest();
      const card = makeOptionalReadyCard('lin-departed');
      gameState.playerField.frontLine = [card];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');
      gameState.playerField.frontLine = [];
      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-departed:keep',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(events.endTurn).toHaveBeenCalledTimes(1);
      expect(gameState.postResolutionAction).toBeUndefined();
    });

    it('falls back to ordinary ready when a deferred source becomes suppressed', () => {
      const { gameState, ctx, events } = setupEndTest();
      const card = makeOptionalReadyCard('lin-suppressed');
      gameState.playerField.frontLine = [card];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');
      card.abilitiesSuppressed = true;
      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-suppressed:keep',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(card.restForDuration).toBe(0);
      expect(events.endTurn).toHaveBeenCalledTimes(1);
    });

    it('resolves multiple optional-ready cards in field order', () => {
      const { gameState, ctx, events } = setupEndTest();
      const first = makeOptionalReadyCard('lin-first');
      const second = makeOptionalReadyCard('lin-second');
      gameState.playerField.frontLine = [first];
      gameState.playerField.energyLine = [second];
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');
      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-first:keep',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );
      expect(gameState.activeResolution?.choices?.map((choice) => choice.id)).toEqual([
        'lin-second:ready',
        'lin-second:keep',
      ]);
      pickChoiceMoves.pickChoice(
        { G: gameState, ctx, events },
        'lin-second:ready',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(first.restForDuration).toBe(1);
      expect(second.restForDuration).toBe(0);
      expect(events.endTurn).toHaveBeenCalledTimes(1);
    });

    it('should end turn if hand size is <= 8', () => {
      const { gameState, ctx, events } = setupEndTest();
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      // Hand size 7
      gameState.playerField.hand = new Array(7).fill(gameState.playerField.deck[0]);

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      expect(events.endTurn).toHaveBeenCalled();
      expect(events.setStage).not.toHaveBeenCalledWith('removeCardsFromHand');
    });

    it('should resolve an over-limit hand through a mandatory pending discard', () => {
      const { gameState, ctx, events } = setupEndTest();
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      gameState.playerField.hand = Array.from({ length: 9 }, (_, index) => ({
        ...embeddedTestCard(gameState.playerField.deck[0]),
        gameCardId: `hand-${index}`,
      }));
      gameState.playerField.frontLine = [
        {
          ...embeddedTestCard(gameState.playerField.deck[0]),
          gameCardId: 'maintenance-card',
          restForDuration: 2,
        },
      ];

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      expect(events.endTurn).not.toHaveBeenCalled();
      expect(events.setActivePlayers).toHaveBeenCalledWith(
        expect.objectContaining({
          value: { '0': 'pickAbilityTarget' },
        }),
      );
      expect(gameState.stage).toBe('pickAbilityTarget');
      expect(gameState.activeResolution?.ability?.id).toBe('system-hand-limit-0');
      expect(gameState.activeResolution?.validTargets).toEqual(
        Array.from({ length: 9 }, (_, index) => `hand-${index}`),
      );

      pickTargetMoves.pickAbilityTarget(
        { G: gameState },
        'hand-0',
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );
      (pickTargetMoves.confirmAbilityTargets as TestMoveFn)(
        { G: gameState, ctx, events },
        getActiveResolutionDecisionToken(gameState.activeResolution, gameState.stage ?? ''),
      );

      expect(gameState.playerField.hand).toHaveLength(8);
      expect(gameState.playerField.removal.map((card) => card.gameCardId)).toContain('hand-0');
      expect(gameState.playerField.frontLine[0].restForDuration).toBe(1);
      expect(events.endTurn).toHaveBeenCalled();
    });

    it('should assign a hand-limit resolution to Player 2 when they end their turn over limit', () => {
      const { gameState, ctx, events } = setupEndTest();
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      // Player 1 (G.playerField) has 5 cards
      gameState.playerField.hand = new Array(5).fill(gameState.playerField.deck[0]);

      gameState.playerTwoField.hand = Array.from({ length: 9 }, (_, index) => ({
        ...gameState.playerTwoField.deck[0],
        gameCardId: `player-two-hand-${index}`,
      }));

      // Player 2 ends turn
      (move as TestMoveFn)(
        { G: gameState, ctx: createTestCtx({ ...ctx, currentPlayer: '1' }), events },
        '1',
      );

      expect(events.endTurn).not.toHaveBeenCalled();
      expect(events.setActivePlayers).toHaveBeenCalledWith(
        expect.objectContaining({
          value: { '1': 'pickAbilityTarget' },
        }),
      );
      expect(gameState.stage).toBe('pickAbilityTarget');
      expect(gameState.activeResolution?.ability?.id).toBe('system-hand-limit-1');
    });

    it('should trigger interactive onTurnEnd abilities and resolve them', () => {
      const { gameState, ctx, events } = setupEndTest();
      const move = endStage.moves?.endTurn;
      if (!move) throw new Error('endTurn move not active');

      // Setup a card with an interactive onTurnEnd ability
      const card: (typeof gameState.playerField.deck)[number] = createTestCard({
        ...embeddedTestCard(gameState.playerField.deck[0]),
        gameCardId: 'test-card',
        abilities: [
          {
            id: 'test-ability',
            timing: 'onTurnEnd',
            actions: [{ type: 'sideline', target: 'choice' }],
          },
        ],
      });
      gameState.playerField.frontLine = [card];

      (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      // Should have queued the ability
      expect(gameState.pendingAbilities.length).toBe(1);

      // Should have called handleResolutionResult which calls setActivePlayers
      expect(events.setActivePlayers).toHaveBeenCalledWith(
        expect.objectContaining({
          value: { '0': 'pickAbilityTarget' },
        }),
      );
    });

    it('recovers a saved End Step even with an able mandatory attacker', () => {
      const { gameState, ctx, events } = setupEndTest();
      const move = endStage.moves?.forceEndTurn;
      if (!move) throw new Error('forceEndTurn move not active');

      const attacker = createTestCard({ color: 'yellow' });
      attacker.restForDuration = 0;
      attacker.keywords = {
        mustAttackIfAble: { name: 'mustAttackIfAble' as const, value: 1 },
      };
      gameState.playerField.frontLine = [attacker];

      const result = (move as TestMoveFn)({ G: gameState, ctx, events }, '0');

      expect(result).toBeUndefined();
      expect(events.endTurn).toHaveBeenCalled();
      expect(events.setStage).not.toHaveBeenCalledWith('removeCardsFromHand');
    });
  });
});
