import { embeddedTestCard } from '../test/factories';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { mainStage } from './main';
import { GameState, Events } from '@core-types';
import { Ctx } from 'boardgame.io';
import { createTestCard } from '../test/factories';
import { createTestCtx, createTestEvents, createTestGameState, TestMoveFn } from '../test/factories';
import * as effectResolver from '../effectResolver';

describe('mainStage Moves (Unit Tests)', () => {
  let G: GameState;
  let ctx: Ctx;
  let events: Events;
  beforeEach(() => {
    G = createTestGameState();
    // Default turn history for main stage
    G.turnHistory.canMoveCards = true;
    G.turnHistory.canApDraw = true;
    G.playerField.apAvailable = 10;
    G.playerField.energyAvailable = 10;
    G.playerField.hand = [createTestCard()];
    ctx = createTestCtx({
      currentPlayer: '0',
      playOrder: ['0', '1'],
      phase: 'main',
    });

    events = createTestEvents();
    vi.spyOn(effectResolver, 'resolvePendingAbilityQueue').mockReturnValue({
      status: 'COMPLETE',
      playerId: '0',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('playToEnergy / playToFrontLine', () => {
    it('should play a card to the energy line and update flags', () => {
      const card = G.playerField.hand[0];
      const cardId = card.gameCardId;

      (mainStage.moves?.playToEnergy as TestMoveFn)({ G, ctx, events }, '0', cardId);

      expect(G.playerField.energyLine).toContain(card);
      expect(G.playerField.hand).not.toContain(card);
      expect(G.turnHistory.canMoveCards).toBe(false);
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.playerField.energyLine[0].restForDuration).toBe(1);
    });

    it('should play a card to the front line and update flags', () => {
      const card = G.playerField.hand[0];
      const cardId = card.gameCardId;

      (mainStage.moves?.playToFrontLine as TestMoveFn)({ G, ctx, events }, '0', cardId);

      expect(G.playerField.frontLine).toContain(card);
      expect(G.playerField.hand).not.toContain(card);
      expect(G.turnHistory.canMoveCards).toBe(false);
      expect(G.turnHistory.canApDraw).toBe(false);
    });

    it('should NOT allow playing a site card to the front line', () => {
      const card = G.playerField.hand[0];
      // transform into site card
      embeddedTestCard(card).type = 'site';
      const cardId = card.gameCardId;

      const result = (mainStage.moves?.playToFrontLine as TestMoveFn)(
        { G, ctx, events },
        '0',
        cardId,
      );

      expect(result).toEqual('INVALID_MOVE');
      expect(G.playerField.frontLine).not.toContain(card);
      expect(G.playerField.hand).toContain(card);
    });
  });

  describe('Raid moves', () => {
    it('exposes cancelRaid through the main stage move path', () => {
      G.pendingRaidCardId = 'pending-raid-card';

      const cancelRaid = mainStage.moves?.cancelRaid as TestMoveFn | undefined;
      expect(cancelRaid).toEqual(expect.any(Function));
      if (!cancelRaid) return;

      cancelRaid({ G, ctx, events });

      expect(G.pendingRaidCardId).toBe('');
    });
  });

  describe('Movement Moves', () => {
    it('should move a card from energy to front line and update canApDraw', () => {
      const card = G.playerField.hand[0];
      G.playerField.energyLine.push(card);
      G.playerField.hand.splice(0, 1);

      (mainStage.moves?.moveToFrontLine as TestMoveFn)({ G, ctx, events }, card.gameCardId, '0');

      expect(G.playerField.frontLine).toContain(card);
      expect(G.playerField.energyLine).not.toContain(card);
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.turnHistory.canMoveCards).toBe(true); // Still true if we only moved
    });

    it('should move a card from front to energy line if it has step keyword', () => {
      const card = G.playerField.hand[0];
      // Add step keyword
      embeddedTestCard(card).keywords.step = { name: 'step', value: 1 };
      G.playerField.frontLine.push(card);
      G.playerField.hand.splice(0, 1);

      (mainStage.moves?.moveToEnergyLine as TestMoveFn)({ G, ctx, events }, card.gameCardId, '0');

      expect(G.playerField.energyLine).toContain(card);
      expect(G.playerField.frontLine).not.toContain(card);
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.turnHistory.canMoveCards).toBe(true);
    });

    it('swaps a Step character with a character on a full energy line', () => {
      const step = createTestCard({
        gameCardId: 'step',
        keywords: { step: { name: 'step', value: 1 } },
        restForDuration: 1,
      });
      const front = ['front-1', 'front-2', 'front-3'].map((gameCardId) =>
        createTestCard({ gameCardId }),
      );
      const partner = createTestCard({ gameCardId: 'partner', restForDuration: 0 });
      const energy = ['energy-1', 'energy-2'].map((gameCardId) => createTestCard({ gameCardId }));
      const site = createTestCard({ gameCardId: 'site', type: 'site' });
      G.playerField.frontLine = [...front, step];
      G.playerField.energyLine = [site, partner, ...energy];
      const moveToEnergy = mainStage.moves?.moveToEnergyLine as TestMoveFn;

      expect(moveToEnergy({ G, ctx, events }, 'step', '0', 'site')).toBe('INVALID_MOVE');
      expect(G.turnHistory.cardsMovedBetweenLines ?? []).toEqual([]);
      expect(G.turnHistory.canApDraw).toBe(true);
      expect(moveToEnergy({ G, ctx, events }, 'step', '0', 'partner')).toBeUndefined();

      expect(G.playerField.frontLine).toEqual([...front, partner]);
      expect(G.playerField.energyLine).toEqual([site, step, ...energy]);
      expect(step.restForDuration).toBe(1);
      expect(partner.restForDuration).toBe(0);
      expect(G.playerField.removal).toEqual([]);
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.turnHistory.cardsMovedBetweenLines).toEqual(['step', 'partner']);
      expect(G.turnHistory.events).toMatchObject([
        {
          type: 'movedToZone',
          cardId: 'step',
          from: 'frontLine',
          to: 'energyLine',
          phase: 'movement',
          zoneChangeCause: { category: 'rule' },
        },
        {
          type: 'movedToZone',
          cardId: 'partner',
          from: 'energyLine',
          to: 'frontLine',
          phase: 'movement',
          zoneChangeCause: { category: 'rule' },
        },
      ]);
    });

    it('should NOT move a card from front to energy line if it does NOT have step keyword', () => {
      const card = G.playerField.hand[0];
      // Ensure no step keyword
      embeddedTestCard(card).keywords.step = undefined;
      G.playerField.frontLine.push(card);
      G.playerField.hand.splice(0, 1);

      const result = (mainStage.moves?.moveToEnergyLine as TestMoveFn)(
        { G, ctx, events },
        card.gameCardId,
        '0',
      );

      expect(result).toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).toContain(card);
      expect(G.playerField.energyLine).not.toContain(card);
    });

    it('should block movement if canMoveCards is false', () => {
      const card = G.playerField.hand[0];
      G.playerField.energyLine.push(card);
      G.playerField.hand.splice(0, 1);
      G.turnHistory.canMoveCards = false;

      const result = (mainStage.moves?.moveToFrontLine as TestMoveFn)(
        { G, ctx, events },
        card.gameCardId,
        '0',
      );

      expect(result).toBe('INVALID_MOVE');
      expect(G.playerField.frontLine).not.toContain(card);
    });
  });

  describe('Field replacement', () => {
    it('does not expose standalone line-removal moves', () => {
      expect(mainStage.moves).not.toHaveProperty('removeFromFrontLine');
      expect(mainStage.moves).not.toHaveProperty('removeFromEnergyLine');
    });
  });

  describe('endMain', () => {
    it('should transition to combat stage and reset flags', () => {
      (mainStage.moves?.endMain as TestMoveFn)({ G, ctx, events });
      expect(G.stage).toBe('combat');
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.turnHistory.canMoveCards).toBe(false);
      expect(events.setStage).toHaveBeenCalledWith('combat');
    });

    it.each(['resolveAbilities', 'pickMoveReplacement', 'drawChoice'] as const)(
      'preserves the native %s stage during onMainPhaseEnd resolution',
      (stage) => {
        vi.mocked(effectResolver.resolvePendingAbilityQueue).mockReturnValueOnce({
          status: 'WAITING_FOR_INPUT',
          playerId: '0',
          stage,
        });

        G.pendingAbilities.push({
          ability: { id: 'end-main-trigger', timing: 'onMainPhaseEnd', actions: [] },
          sourceCardId: 'source',
          playerId: '0',
        });

        (mainStage.moves?.endMain as TestMoveFn)({ G, ctx, events });

        expect(G.stage).toBe(stage);
        expect(events.setStage).not.toHaveBeenCalledWith('combat');
        expect(events.setActivePlayers).toHaveBeenCalledWith({
          value: { '0': stage },
          moveLimit: undefined,
        });
      },
    );
  });
  describe('executeAndResolve (Integration)', () => {
    it('should call resolvePendingAbilityQueue if movement triggers an ability', () => {
      // Create a mock card and manually set abilitiesTriggered in the move result
      const card = G.playerField.hand[0];

      // Setup a situation where an ability is already pending or triggered
      G.pendingAbilities.push({
        ability: { id: 'mock', timing: 'onPlayed', actions: [] },
        sourceCardId: 'mock',
        playerId: '0',
      });

      (mainStage.moves?.playToFrontLine as TestMoveFn)({ G, ctx, events }, '0', card.gameCardId);

      // Check if resolvePendingAbilityQueue was called
      expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalled();
    });

    it('should handle pendingInteractive from playCardLogic', () => {
      // Create a card with an 'onPlayed' ability that is interactive
      const card = createTestCard();
      card.abilities = [
        {
          id: 'test-ability',
          timing: 'onPlayed',
          actions: [{ type: 'draw', count: 1 }],
        },
      ];
      G.playerField.hand = [card];
      G.playerField.apAvailable = 10;

      // We need to ensure the engine thinks it's interactive
      // Mocking playCardLogic to return a result that indicates pending
      vi.spyOn(effectResolver, 'playCardLogic').mockReturnValue(true);

      (mainStage.moves!.playToFrontLine as TestMoveFn)({ G, ctx, events }, '0', card.gameCardId);

      expect(effectResolver.resolvePendingAbilityQueue).toHaveBeenCalled();
    });
  });
});
