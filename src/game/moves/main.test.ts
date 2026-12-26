import { describe, it, expect, vi, beforeEach } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import {
  createTestGameState,
  createTestCard,
  createTestAbility,
  createTestApCard,
} from '../test/factories';
import { moves } from './main';
import * as effectResolver from '../effectResolver';
import * as playCost from '../effectResolver/queries/getEffectivePlayCost';
import * as quotedReductions from '../effectResolver/mutators/consumePlayCostReductions';

import * as atoms from '../atoms';
import { Card } from '@core-types';
import { moves as combatMoves } from './combat';
import { orchestration as sharedMoves } from './shared';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    getPlayerField: vi.fn(),
    updateEnergyAvailable: vi.fn(),
    playCardLogic: vi.fn(),
    triggerAbilities: vi.fn(),
    moveCard: vi.fn(),
    canPlayCard: vi.fn(),
    checkPlayRestrictions: vi.fn(),
  };
});

vi.mock('../atoms', async () => {
  const actual = await vi.importActual<typeof import('../atoms')>('../atoms');
  return {
    ...actual,
    moveCard: vi.fn(),
    payAp: vi.fn(),
    lockTurnHistory: vi.fn(),
  };
});

vi.mock('./combat', async () => {
  const actual = await vi.importActual<typeof import('./combat')>('./combat');
  return {
    ...actual,
    moves: {
      ...actual.moves,
      startAttack: vi.fn(),
      startSnipeAttack: vi.fn(),
    },
  };
});

describe('main moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Default mocks
    vi.mocked(effectResolver.getPlayerField).mockImplementation((G, id) =>
      id === '0' ? G.playerField : G.playerTwoField,
    );
  });

  describe('playToRaid', () => {
    it('sets pendingRaidCardId', () => {
      const G = createTestGameState();
      moves.playToRaid(G, 'c1');
      expect(G.pendingRaidCardId).toBe('c1');
    });
  });

  describe('playToLine', () => {
    it('plays card to line and updates state', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', apCost: 1 });
      G.playerField.hand = [card];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);
      vi.mocked(effectResolver.playCardLogic).mockReturnValue(false); // No interactive

      moves.playToLine(G, '0', 'c1', 'energyLine');

      expect(atoms.payAp).toHaveBeenCalledWith(G.playerField, 1);
      expect(effectResolver.playCardLogic).toHaveBeenCalledWith(
        G,
        '0',
        'c1',
        'energyLine',
        'hand',
        {
          playMode: 'normal',
          playState: undefined,
          apCostPaid: 1,
          handUse: { name: card.name, aliases: card.aliases, requiredEnergy: card.requiredEnergy },
          onPlacementCommitted: expect.any(Function),
        },
      );
      expect(atoms.lockTurnHistory).toHaveBeenCalled();
      expect(G.pendingRaidCardId).toBe('');
    });

    it('returns INVALID_MOVE for site card on frontLine', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', type: 'site' });
      G.playerField.hand = [card];

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('auto-sidelines event cards played to frontLine', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', type: 'event' });
      G.playerField.hand = [card];
      G.playerField.frontLine = [card]; // Mocked as if already placed by playCardLogic

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);
      vi.mocked(effectResolver.playCardLogic).mockReturnValue(false);

      moves.playToLine(G, '0', 'c1', 'frontLine');

      expect(effectResolver.moveCard).toHaveBeenCalledWith(G, 'c1', 'sidelined', 'c1');
    });

    it('Player 2 can play to line (Symmetry)', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerTwoField.hand = [card];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);

      moves.playToLine(G, '1', 'c1', 'energyLine');

      expect(effectResolver.getPlayerField).toHaveBeenCalledWith(G, '1');
      expect(atoms.payAp).toHaveBeenCalledWith(G.playerTwoField, expect.any(Number));
    });

    it('finalizes play cleanup when full-line replacement is required', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', apCost: 1 });
      G.playerField.hand = [card];
      const replacementPrompt = {
        status: 'WAITING_FOR_INPUT' as const,
        stage: 'pickFieldReplacement' as const,
        playerId: '0',
      };
      const consumePlayCostReductions = vi
        .spyOn(quotedReductions, 'consumeQuotedPlayCostReductions')
        .mockImplementation(() => undefined);

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);
      vi.mocked(effectResolver.playCardLogic).mockReturnValue(replacementPrompt);

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');

      expect(result).toBe(replacementPrompt);
      expect(consumePlayCostReductions).not.toHaveBeenCalled();
      consumePlayCostReductions.mockRestore();
      expect(effectResolver.updateEnergyAvailable).toHaveBeenCalledWith(G, G.playerField, '0');
      expect(atoms.lockTurnHistory).toHaveBeenCalled();
      expect(G.pendingRaidCardId).toBe('');
    });

    it('returns INVALID_MOVE when card is not found in hand', () => {
      const G = createTestGameState();
      const result = moves.playToLine(G, '0', 'non-existent', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when canPlayCard returns false', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.hand = [card];
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(false);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when checkPlayRestrictions returns false', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.hand = [card];
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(false);

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('rejects an unaffordable play before marking any AP used', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', apCost: 2 });
      G.playerField.hand = [card];
      G.playerField.apLine = [createTestApCard()];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(false);

      const mockCost: { apCost: number; energyCost: number; colorRequired: Card['color'][] } = {
        apCost: 2,
        energyCost: 0,
        colorRequired: [],
      };
      const getEffectivePlayCostSpy = vi
        .spyOn(playCost, 'quotePlayCost')
        .mockReturnValue({ cardId: 'c1', printedRequiredEnergy: 0, cost: mockCost, effects: [] });

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
      expect(atoms.payAp).not.toHaveBeenCalled();
      expect(G.playerField.apLine[0].isUsed).toBe(false);

      getEffectivePlayCostSpy.mockRestore();
    });

    it('handles playState restrictions with costs', () => {
      const G = createTestGameState();
      G.playerField.apLine = [createTestApCard(), createTestApCard()];
      G.playerField.apAvailable = 2;
      const card = createTestCard({
        gameCardId: 'c1',
        playRestrictions: [
          {
            playState: 'resting',
            zone: 'any',
            conditions: [],
            cost: { ap: 1 },
          },
        ],
      });
      G.playerField.hand = [card];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);

      const conditionsMetSpy = vi
        .spyOn(effectResolver.EffectResolver.query, 'conditionsMet')
        .mockReturnValue(true);
      const canAffordCostSpy = vi
        .spyOn(effectResolver.EffectResolver.query, 'canAffordCost')
        .mockReturnValue(true);
      const payCostSpy = vi.spyOn(effectResolver.EffectResolver, 'payCost').mockReturnValue(true);
      const playCardLogicSpy = vi.mocked(effectResolver.playCardLogic).mockReturnValue(false);

      moves.playToLine(G, '0', 'c1', 'frontLine');

      expect(conditionsMetSpy).toHaveBeenCalled();
      expect(canAffordCostSpy).toHaveBeenCalled();
      expect(payCostSpy).toHaveBeenCalled();
      expect(playCardLogicSpy).toHaveBeenCalledWith(G, '0', 'c1', 'frontLine', 'hand', {
        playMode: 'normal',
        playState: 'resting',
        apCostPaid: 1,
        handUse: { name: card.name, aliases: card.aliases, requiredEnergy: card.requiredEnergy },
        onPlacementCommitted: expect.any(Function),
      });

      conditionsMetSpy.mockRestore();
      canAffordCostSpy.mockRestore();
      payCostSpy.mockRestore();
    });

    it('passes reduced apCostPaid to playCardLogic when play cost reduction applies', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', apCost: 1 });
      G.playerField.hand = [card];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);
      const playCardLogicSpy = vi.mocked(effectResolver.playCardLogic).mockReturnValue(false);
      const quoteSpy = vi.spyOn(playCost, 'quotePlayCost').mockReturnValue({
        cost: { apCost: 0, energyCost: 0 },
        cardId: 'c1',
        printedRequiredEnergy: 0,
        effects: [],
      });

      moves.playToLine(G, '0', 'c1', 'frontLine');

      expect(atoms.payAp).toHaveBeenCalledWith(G.playerField, 0);
      expect(playCardLogicSpy).toHaveBeenCalledWith(G, '0', 'c1', 'frontLine', 'hand', {
        playMode: 'normal',
        playState: undefined,
        apCostPaid: 0,
        handUse: { name: card.name, aliases: card.aliases, requiredEnergy: card.requiredEnergy },
        onPlacementCommitted: expect.any(Function),
      });
      quoteSpy.mockRestore();
    });

    it('returns interactive prompt if payCost returns one', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'c1',
        playRestrictions: [
          {
            playState: 'resting',
            zone: 'any',
            conditions: [],
            cost: { ap: 1 },
          },
        ],
      });
      G.playerField.hand = [card];

      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);

      const interactivePrompt = {
        status: 'WAITING_FOR_INPUT' as const,
        stage: 'pickAbilityChoice' as const,
        playerId: '0',
      };

      const conditionsMetSpy = vi
        .spyOn(effectResolver.EffectResolver.query, 'conditionsMet')
        .mockReturnValue(true);
      const canAffordCostSpy = vi
        .spyOn(effectResolver.EffectResolver.query, 'canAffordCost')
        .mockReturnValue(true);
      const payCostSpy = vi
        .spyOn(effectResolver.EffectResolver, 'payCost')
        .mockReturnValue(interactivePrompt);

      const result = moves.playToLine(G, '0', 'c1', 'frontLine');

      expect(result).toBe(interactivePrompt);

      conditionsMetSpy.mockRestore();
      canAffordCostSpy.mockRestore();
      payCostSpy.mockRestore();
    });
  });

  describe('moveBetweenLines', () => {
    it('moves card from energy to frontLine', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];

      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);

      moves.moveBetweenLines(G, '0', 'c1', 'frontLine');

      expect(G.playerField.frontLine).toContainEqual(expect.objectContaining({ gameCardId: 'c1' }));
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: 'c1',
          from: 'energyLine',
          to: 'frontLine',
          playerId: '0',
          phase: 'movement',
          zoneChangeCause: { category: 'rule' },
        }),
      );
      expect(G.turnHistory.canApDraw).toBe(false);
    });

    it('returns INVALID_MOVE when moving to energy without step keyword', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1', keywords: {} });
      G.playerField.frontLine = [card];

      const result = moves.moveBetweenLines(G, '0', 'c1', 'energyLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('allows move to energy with step keyword', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({
        gameCardId: 'c1',
        keywords: { step: { name: 'step', value: 1 } },
      });
      G.playerField.frontLine = [card];

      moves.moveBetweenLines(G, '0', 'c1', 'energyLine');
      expect(G.playerField.energyLine).toContainEqual(
        expect.objectContaining({ gameCardId: 'c1' }),
      );
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: 'c1',
          from: 'frontLine',
          to: 'energyLine',
          playerId: '0',
        }),
      );
    });

    it('allows movement after AP draw (regression)', () => {
      const G = createTestGameState();
      G.playerField.apAvailable = 1;
      G.playerField.apLine[0].isAvailable = true;
      G.playerField.apLine[0].isUsed = false;
      G.turnHistory.canMoveCards = true;
      G.turnHistory.canApDraw = true;

      const card1 = createTestCard({ gameCardId: 'c1' });
      const card2 = createTestCard({ gameCardId: 'c2' });
      G.playerField.energyLine = [card1, card2];

      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);
      vi.mocked(atoms.payAp).mockReturnValue(true);

      // 1. Perform AP draw
      sharedMoves.payApDraw(G, '0');
      expect(G.turnHistory.canApDraw).toBe(false);
      expect(G.turnHistory.canMoveCards).toBe(true);

      // 2. Perform first move
      moves.moveBetweenLines(G, '0', 'c1', 'frontLine');
      expect(G.playerField.frontLine).toContainEqual(expect.objectContaining({ gameCardId: 'c1' }));

      // 3. Confirm multiple moves are allowed (as per user feedback)
      moves.moveBetweenLines(G, '0', 'c2', 'frontLine');
      expect(G.playerField.frontLine).toContainEqual(expect.objectContaining({ gameCardId: 'c2' }));
      expect(
        G.turnHistory.events.filter(
          (event) => event.type === 'movedToZone' && event.to === 'frontLine',
        ),
      ).toHaveLength(2);
      expect(G.turnHistory.canMoveCards).toBe(true);
      expect(G.turnHistory.cardsMovedBetweenLines).toEqual(['c1', 'c2']);
    });

    it('returns INVALID_MOVE when attempting to move the same card twice in one turn', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];

      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);

      const firstMove = moves.moveBetweenLines(G, '0', 'c1', 'frontLine');
      expect(firstMove).not.toBe(INVALID_MOVE);
      expect(G.turnHistory.cardsMovedBetweenLines).toContain('c1');

      // Attempt to move c1 again in the same turn
      const secondMove = moves.moveBetweenLines(G, '0', 'c1', 'energyLine');
      expect(secondMove).toBe(INVALID_MOVE);
    });

    it('prevents a unit with Step from moving front -> energy -> front in the same turn', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({
        gameCardId: 'step-unit',
        keywords: { step: { name: 'step', value: 1 } },
      });
      G.playerField.frontLine = [card];

      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);

      // Move front -> energy using Step
      const firstMove = moves.moveBetweenLines(G, '0', 'step-unit', 'energyLine');
      expect(firstMove).not.toBe(INVALID_MOVE);
      expect(G.turnHistory.cardsMovedBetweenLines).toContain('step-unit');

      // Attempt to move energy -> front in the same turn
      const secondMove = moves.moveBetweenLines(G, '0', 'step-unit', 'frontLine');
      expect(secondMove).toBe(INVALID_MOVE);
    });

    it('records extra draw history when AP draw is performed', () => {
      const G = createTestGameState();
      G.playerField.apAvailable = 1;
      G.playerField.apLine[0].isAvailable = true;
      G.playerField.apLine[0].isUsed = false;
      G.playerField.deck = [createTestCard({ gameCardId: 'drawn-card' })];
      G.turnHistory.canApDraw = true;

      vi.mocked(atoms.payAp).mockReturnValue(true);

      sharedMoves.payApDraw(G, '0');

      expect(G.turnHistory.events).toContainEqual({
        type: 'extraDraw',
        playerId: '0',
        paidAp: true,
      });
    });

    it('allows a passive effect to make extra draw free', () => {
      const G = createTestGameState();
      G.playerField.apAvailable = 0;
      G.playerField.apLine[0].isAvailable = true;
      G.playerField.apLine[0].isUsed = true;
      G.playerField.deck = [createTestCard({ gameCardId: 'drawn-card' })];
      G.turnHistory.canApDraw = true;
      G.playerField.frontLine = [
        createTestCard({
          gameCardId: 'free-draw-source',
          abilities: [
            createTestAbility({
              id: 'free-extra-draw',
              timing: 'duringYourTurn',
              actions: [{ type: 'reduceExtraDrawCost', amount: 1 }],
            }),
          ],
        }),
      ];

      sharedMoves.payApDraw(G, '0');

      expect(atoms.payAp).not.toHaveBeenCalled();
      expect(G.turnHistory.events).toContainEqual({
        type: 'extraDraw',
        playerId: '0',
        paidAp: false,
      });
      expect(G.playerField.hand.map((card) => card.gameCardId)).toContain('drawn-card');
    });

    it('returns INVALID_MOVE when G.turnHistory.canMoveCards is false', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = false;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];

      const result = moves.moveBetweenLines(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when card is not found in source line', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;

      const result = moves.moveBetweenLines(G, '0', 'non-existent', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when blocked by a movementRestriction field effect', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];

      G.fieldEffects = [
        {
          type: 'movementRestriction',
          sourceZone: 'energyLine',
          destinationZone: 'frontLine',
          targetPlayer: 'self',
          targetCardIds: ['c1'],
          sourceCardId: 'source-1',
          playerId: '0',
          duration: 'permanent',
        },
      ];

      const result = moves.moveBetweenLines(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when blocked by opponent movementRestriction field effect', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];

      G.fieldEffects = [
        {
          type: 'movementRestriction',
          sourceZone: 'energyLine',
          destinationZone: 'frontLine',
          targetPlayer: 'opponent',
          targetCardIds: ['c1'],
          sourceCardId: 'source-1',
          playerId: '1',
          duration: 'permanent',
        },
      ];

      const result = moves.moveBetweenLines(G, '0', 'c1', 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('calls moveCardInGameState and returns the result if line is full', () => {
      const G = createTestGameState();
      G.turnHistory.canMoveCards = true;
      const card = createTestCard({ gameCardId: 'c1' });
      G.playerField.energyLine = [card];
      G.playerField.frontLine = Array.from({ length: 4 }, (_, i) =>
        createTestCard({ gameCardId: `front-${i}` }),
      );

      vi.mocked(effectResolver.checkPlayRestrictions).mockReturnValue(true);

      const result = moves.moveBetweenLines(G, '0', 'c1', 'frontLine');

      expect(result).toEqual({
        status: 'WAITING_FOR_INPUT',
        stage: 'pickFieldReplacement',
        playerId: '0',
      });
      expect(G.pendingPlayCard).toBeDefined();
      expect(G.pendingPlayCard?.cardId).toBe('c1');
    });
  });

  describe('removeFromLine', () => {
    it('removes card when line has 4 cards', () => {
      const G = createTestGameState();
      const cards = Array.from({ length: 4 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
      G.playerField.frontLine = cards;

      moves.removeFromLine(G, '0', 0, 'frontLine');

      expect(G.playerField.frontLine).toHaveLength(3);
      expect(G.playerField.removal).toHaveLength(1);
      expect(G.playerField.removal[0].gameCardId).toBe('c0');
    });

    it('moves cards under a removed raid stack to sideline', () => {
      const G = createTestGameState();
      const baseCard = createTestCard({
        gameCardId: 'base-card',
        name: 'Base Card',
        visibility: 'public',
      });
      const hiddenUnderCard = createTestCard({
        gameCardId: 'hidden-under-card',
        name: 'Hidden Under Card',
        visibility: 'hidden',
      });
      const raidCard = createTestCard({
        gameCardId: 'raid-card',
        name: 'Raid Card',
        isRaided: true,
        raidedCard: 'base-card',
        cardsUnder: [baseCard, hiddenUnderCard],
      });

      G.playerField.frontLine = [
        raidCard,
        createTestCard({ gameCardId: 'c1' }),
        createTestCard({ gameCardId: 'c2' }),
        createTestCard({ gameCardId: 'c3' }),
      ];

      moves.removeFromLine(G, '0', 0, 'frontLine');

      expect(G.playerField.frontLine.map((card) => card.gameCardId)).toEqual(['c1', 'c2', 'c3']);
      expect(G.playerField.removal.map((card) => card.gameCardId)).toEqual(['raid-card']);
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toEqual([
        'base-card',
        'hidden-under-card',
      ]);
      expect(G.playerField.sidelined.map((card) => card.visibility)).toEqual(['public', 'public']);

      const removedRaidCard = G.playerField.removal[0];
      expect(removedRaidCard.isRaided).toBe(false);
      expect(removedRaidCard.cardsUnder).toHaveLength(0);
    });

    it('returns INVALID_MOVE when line has fewer than 4 cards', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [createTestCard()];

      const result = moves.removeFromLine(G, '0', 0, 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when card index is out of bounds or invalid', () => {
      const G = createTestGameState();
      const cards = Array.from({ length: 4 }, (_, i) => createTestCard({ gameCardId: `c${i}` }));
      G.playerField.frontLine = cards;

      const result = moves.removeFromLine(G, '0', 5, 'frontLine');
      expect(result).toBe(INVALID_MOVE);
    });
  });
  describe('endMain', () => {
    it('sets stage to combat and triggers abilities', () => {
      const G = createTestGameState();
      vi.mocked(effectResolver.triggerAbilities).mockReturnValue(true);

      const result = moves.endMain(G, '0');

      expect(G.stage).toBe('combat');
      expect(result.pendingAbilities).toBe(true);
      expect(atoms.lockTurnHistory).toHaveBeenCalled();
    });
  });

  describe('activateMainAbility', () => {
    it('triggers activateMain ability', () => {
      const G = createTestGameState();
      const ability = createTestAbility({ id: 'a1', timing: 'activateMain' });
      const card = createTestCard({ gameCardId: 'c1', abilities: [ability] });
      G.playerField.frontLine = [card];

      moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(effectResolver.triggerAbilities).toHaveBeenCalledWith(
        G,
        'activateMain',
        expect.objectContaining({
          sourceCardId: 'c1',
          specificAbilityId: 'a1',
        }),
      );
      expect(atoms.lockTurnHistory).toHaveBeenCalled();
    });

    it('triggers a hand activateMain ability when its zone condition allows hand', () => {
      const G = createTestGameState();
      const ability = createTestAbility({
        id: 'a1',
        timing: 'activateMain',
        conditions: [{ type: 'zoneCheck', value: 'hand' }],
      });
      const card = createTestCard({ gameCardId: 'c1', abilities: [ability] });
      G.playerField.hand = [card];

      const result = moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(result).not.toBe(INVALID_MOVE);
      expect(effectResolver.triggerAbilities).toHaveBeenCalledWith(
        G,
        'activateMain',
        expect.objectContaining({
          sourceCardId: 'c1',
          specificAbilityId: 'a1',
        }),
      );
    });

    it('returns INVALID_MOVE when the card abilities are suppressed', () => {
      const G = createTestGameState();
      const ability = createTestAbility({ id: 'a1', timing: 'activateMain' });
      const card = createTestCard({
        gameCardId: 'c1',
        abilities: [ability],
        abilitiesSuppressed: true,
      });
      G.playerField.frontLine = [card];

      const result = moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(result).toBe(INVALID_MOVE);
      expect(effectResolver.triggerAbilities).not.toHaveBeenCalled();
    });

    it('allows an unraided raid card to use activateMain when the ability is not raid-gated', () => {
      const G = createTestGameState();
      const ability = createTestAbility({ id: 'a1', timing: 'activateMain' });
      const card = createTestCard({
        gameCardId: 'c1',
        abilities: [ability],
        raidTargets: ['Target'],
        isRaided: false,
      });
      G.playerField.frontLine = [card];

      const result = moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(result).not.toBe(INVALID_MOVE);
      expect(effectResolver.triggerAbilities).toHaveBeenCalledWith(
        G,
        'activateMain',
        expect.objectContaining({
          sourceCardId: 'c1',
          specificAbilityId: 'a1',
        }),
      );
    });

    it('returns INVALID_MOVE for an unraided raid card when the activateMain ability has isRaided', () => {
      const G = createTestGameState();
      const ability = createTestAbility({
        id: 'a1',
        timing: 'activateMain',
        conditions: [{ type: 'isRaided' }],
      });
      const card = createTestCard({
        gameCardId: 'c1',
        abilities: [ability],
        raidTargets: ['Target'],
        isRaided: false,
      });
      G.playerField.frontLine = [card];

      const result = moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when card is not found on the field', () => {
      const G = createTestGameState();
      const result = moves.activateMainAbility(G, '0', 'non-existent', 'a1');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when specified ability is not found on the card', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'c1', abilities: [] });
      G.playerField.frontLine = [card];

      const result = moves.activateMainAbility(G, '0', 'c1', 'non-existent-ability');
      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE when EffectResolver.canActivateAbility returns false', () => {
      const G = createTestGameState();
      const ability = createTestAbility({ id: 'a1', timing: 'activateMain' });
      const card = createTestCard({ gameCardId: 'c1', abilities: [ability] });
      G.playerField.frontLine = [card];

      const canActivateAbilitySpy = vi
        .spyOn(effectResolver.EffectResolver, 'canActivateAbility')
        .mockReturnValue(false);

      const result = moves.activateMainAbility(G, '0', 'c1', 'a1');

      expect(result).toBe(INVALID_MOVE);
      expect(canActivateAbilitySpy).toHaveBeenCalled();

      canActivateAbilitySpy.mockRestore();
    });
  });

  describe('attack / snipeAttack', () => {
    it('delegates to combatMoves and sets stage', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'attacker-0' }),
        createTestCard({ gameCardId: 'attacker-1' }),
      ];
      vi.mocked(combatMoves.startAttack).mockReturnValue({ status: 'COMPLETE', playerId: '0' });

      moves.attack(G, 1, '0', []);

      expect(atoms.lockTurnHistory).toHaveBeenCalled();
      expect(combatMoves.startAttack).toHaveBeenCalledWith(G, 1, '0', undefined);
      expect(G.stage).toBe('combat');
    });

    it('snipeAttack delegates correctly', () => {
      const G = createTestGameState();
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'attacker-0' }),
        createTestCard({
          gameCardId: 'attacker-1',
          keywords: { snipe: { name: 'snipe', value: 1 } },
        }),
      ];
      G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];
      vi.mocked(combatMoves.startSnipeAttack).mockReturnValue({
        status: 'COMPLETE',
        playerId: '0',
      });

      moves.snipeAttack(G, 1, '0', []);

      expect(combatMoves.startSnipeAttack).toHaveBeenCalledWith(G, 1, '0', undefined);
      expect(G.stage).toBe('combat');
    });

    it('queues Snipe from Main when a first-attack grant will apply', () => {
      const G = createTestGameState({ stage: 'main' });
      const attacker = createTestCard({ gameCardId: 'attacker', restForDuration: 0 });
      G.playerField.frontLine = [attacker];
      G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'defender' })];
      G.fieldEffects = [
        {
          type: 'firstAttackKeyword',
          duration: 'turn',
          sourceCardId: 'event',
          playerId: '0',
          targetCardId: attacker.gameCardId,
          keyword: 'snipe',
          value: 1,
        },
      ];

      expect(moves.snipeAttack(G, 0, '0', [])).toEqual({ pendingAbilities: true });
      expect(G.postResolutionAction).toMatchObject({
        type: 'mainPhaseEnd',
        next: { type: 'attack', cardId: attacker.gameCardId, attackType: 'snipe' },
      });
    });

    it.each([
      ['attack', 'life'],
      ['snipeAttack', 'snipe'],
    ] as const)(
      'queues %s by card ID for an attack of type %s when an end-main trigger shifts the line',
      (move, attackType) => {
        const G = createTestGameState({ stage: 'main' });
        G.playerField.frontLine = [
          createTestCard({ gameCardId: 'left' }),
          createTestCard({ gameCardId: 'middle' }),
          createTestCard({
            gameCardId: 'right',
            restForDuration: 0,
            keywords: { snipe: { name: 'snipe', value: 1 } },
          }),
        ];
        G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'target' })];
        vi.mocked(effectResolver.triggerAbilities).mockImplementation(() => {
          G.playerField.frontLine.splice(1, 1);
          return false;
        });

        expect(moves[move](G, 2, '0', [])).toEqual({ pendingAbilities: true });
        expect(G.postResolutionAction).toMatchObject({
          type: 'mainPhaseEnd',
          next: { type: 'attack', cardId: 'right', attackType },
        });
        expect(combatMoves.startAttack).not.toHaveBeenCalled();
        expect(combatMoves.startSnipeAttack).not.toHaveBeenCalled();
      },
    );

    it('returns INVALID_MOVE if startAttack returns an invalid result', () => {
      const G = createTestGameState();
      const mockInvalidResult: ReturnType<typeof combatMoves.startAttack> = { invalid: true };
      vi.mocked(combatMoves.startAttack).mockReturnValue(mockInvalidResult);

      const result = moves.attack(G, 1, '0', []);

      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE if startSnipeAttack returns an invalid result', () => {
      const G = createTestGameState();
      const mockInvalidResult: ReturnType<typeof combatMoves.startSnipeAttack> = { invalid: true };
      vi.mocked(combatMoves.startSnipeAttack).mockReturnValue(mockInvalidResult);

      const result = moves.snipeAttack(G, 1, '0', []);

      expect(result).toBe(INVALID_MOVE);
    });
  });
});
