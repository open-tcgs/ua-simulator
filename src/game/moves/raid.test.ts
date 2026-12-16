import { describe, it, expect, vi, beforeEach } from 'vitest';
import { INVALID_MOVE } from 'boardgame.io/core';
import { createTestGameState, createTestCard } from '../test/factories';
import { executeRaid } from '../movement/stacks';
import { executeActions } from '../effectResolver/execute';
import { moves } from './raid';
import * as utils from '@engine/utils';
import * as effectResolver from '../effectResolver';
import * as playCost from '../effectResolver/queries/getEffectivePlayCost';
import * as atoms from '../atoms';
import * as raidLogic from '../effectResolver/logic/abilityMoves/raid';

vi.mock('../effectResolver', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver')>('../effectResolver');
  return {
    ...actual,
    canPlayCard: vi.fn(),
  };
});

vi.mock('@engine/utils', async () => {
  const actual = await vi.importActual<typeof import('@engine/utils')>('@engine/utils');
  return {
    ...actual,
    isRaidTargetMatch: vi.fn(),
  };
});

vi.mock('../atoms', async () => {
  const actual = await vi.importActual<typeof import('../atoms')>('../atoms');
  return {
    ...actual,
    payAp: vi.fn(() => true),
  };
});

vi.mock('../effectResolver/logic/abilityMoves/raid', async () => {
  const actual = await vi.importActual<typeof import('../effectResolver/logic/abilityMoves/raid')>(
    '../effectResolver/logic/abilityMoves/raid',
  );
  return {
    ...actual,
    executeRaid: vi.fn(),
  };
});

describe('raid moves', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('raidCard', () => {
    it('does not displace another unit after an onPlayed observer restores capacity', () => {
      const G = createTestGameState();
      const base = createTestCard({ gameCardId: 'base', name: 'Base' });
      const observer = createTestCard({ gameCardId: 'observer' });
      G.playerField.frontLine = [base, observer, createTestCard(), createTestCard()];
      G.playerField.hand = [
        createTestCard({
          gameCardId: 'top',
          raidTargets: ['Base'],
          abilities: [
            {
              id: 'limit',
              timing: 'continuous',
              actions: [{ type: 'modifyFrontLineLimit', amount: -1 }],
            },
          ],
        }),
      ];
      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      vi.mocked(raidLogic.executeRaid).mockImplementationOnce(executeRaid);
      executeActions(
        G,
        [
          {
            type: 'delayedTrigger',
            abilityTiming: 'onPlayed',
            delayedAbility: {
              id: 'leave',
              timing: 'onPlayed',
              actions: [{ type: 'sideline', target: 'self' }],
            },
          },
        ],
        observer.gameCardId,
        '0',
      );
      const result = moves.raidCard(G, '0', {
        handCardId: 'top',
        targetCardId: 'base',
        targetZone: 'frontLine',
      });
      expect(G.playerField.frontLine.map((card) => card.gameCardId)).toContain('top');
      expect(G.playerField.frontLine).toHaveLength(3);
      expect(G.playerField.sidelined.map((card) => card.gameCardId)).toContain('observer');
      expect(result).not.toMatchObject({ stage: 'pickFieldReplacement' });
      expect(G.pendingPlayCard).toBeUndefined();
    });

    it('dispatches stepped Raid triggers for the original base rather than the tucked top', () => {
      const G = createTestGameState();
      const base = createTestCard({
        gameCardId: 'base',
        visibility: 'public',
        abilities: [
          {
            id: 'base-raid',
            timing: 'whenRaidedOn',
            description: 'Draw.',
            actions: [{ type: 'draw', count: 1 }],
          },
        ],
      });
      const previousTop = createTestCard({
        gameCardId: 'old-top',
        isRaided: true,
        raidedCard: base.gameCardId,
        cardsUnder: [base],
      });
      const raid = createTestCard({ gameCardId: 'new-top', raidTargets: ['base'] });
      G.playerField.frontLine = [previousTop];
      G.playerField.hand = [raid];
      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      const triggers = vi.spyOn(effectResolver, 'triggerAbilities').mockReturnValue(false);
      try {
        moves.raidCard(G, '0', {
          handCardId: raid.gameCardId,
          targetCardId: previousTop.gameCardId,
          targetZone: 'frontLine',
        });
        expect(triggers).toHaveBeenCalledWith(
          G,
          'whenRaidedOn',
          expect.objectContaining({
            triggeringCardId: base.gameCardId,
            causeCardId: raid.gameCardId,
            triggeringCardPreviousState: base,
          }),
          [base],
          true,
        );
        expect(triggers).toHaveBeenCalledWith(
          G,
          'onPlayed',
          expect.objectContaining({
            triggeringCardId: raid.gameCardId,
            previousZone: 'hand',
            previousPlayerId: '0',
          }),
          [],
          true,
        );
      } finally {
        triggers.mockRestore();
      }
    });

    it('executes raid and updates turn history', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({
        gameCardId: 'raid-id',
        apCost: 1,
        raidTargets: ['Target Name'],
      });
      const targetCard = createTestCard({ gameCardId: 'target-id', name: 'Target Name' });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];
      G.turnHistory.canMoveCards = true;

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).not.toBe(INVALID_MOVE);
      expect(atoms.payAp).toHaveBeenCalledWith(G.playerField, 1);
      expect(raidLogic.executeRaid).toHaveBeenCalled();
      expect(G.turnHistory.canMoveCards).toBe(false);
      expect(G.turnHistory.canApDraw).toBe(false);
    });

    it('returns INVALID_MOVE if raid card not in hand', () => {
      const G = createTestGameState();
      const targetCard = createTestCard({ gameCardId: 'target-id' });
      G.playerField.frontLine = [targetCard];

      const result = moves.raidCard(G, '0', {
        handCardId: 'missing',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).toBe(INVALID_MOVE);
    });

    it('returns INVALID_MOVE if target does not match', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({ gameCardId: 'raid-id' });
      const targetCard = createTestCard({ gameCardId: 'target-id' });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(false);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).toBe(INVALID_MOVE);
    });

    it('rejects an Energy Line raid before validation, AP payment, or state mutation', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({
        gameCardId: 'raid-id',
        apCost: 1,
        raidTargets: ['Target Name'],
        prohibitedFieldEntryZones: ['energyLine'],
      });
      const targetCard = createTestCard({ gameCardId: 'target-id', name: 'Target Name' });
      G.playerField.hand = [raidCard];
      G.playerField.energyLine = [targetCard];

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'energyLine',
      });

      expect(result).toBe(INVALID_MOVE);
      expect(effectResolver.canPlayCard).not.toHaveBeenCalled();
      expect(atoms.payAp).not.toHaveBeenCalled();
      expect(raidLogic.executeRaid).not.toHaveBeenCalled();
      expect(G.playerField.hand).toEqual([raidCard]);
      expect(G.playerField.energyLine).toEqual([targetCard]);
    });

    it('returns INVALID_MOVE if canPlayCard is false (energy/AP check)', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({ gameCardId: 'raid-id' });
      const targetCard = createTestCard({ gameCardId: 'target-id' });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(false);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).toBe(INVALID_MOVE);
    });

    it('Player 2 can raid (Symmetry)', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({
        gameCardId: 'raid-id',
        apCost: 1,
        raidTargets: ['Target Name'],
      });
      const targetCard = createTestCard({ gameCardId: 'target-id', name: 'Target Name' });
      G.playerTwoField.hand = [raidCard];
      G.playerTwoField.frontLine = [targetCard];
      G.playerTwoField.apAvailable = 1;
      G.playerTwoField.energyAvailable = 0;

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);

      moves.raidCard(G, '1', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(raidLogic.executeRaid).toHaveBeenCalledWith(
        G,
        G.playerTwoField,
        '1',
        raidCard,
        targetCard,
        'frontLine',
        0,
        'raid-id',
        '1',
      );
    });

    it('returns INVALID_MOVE when target is already raided', async () => {
      const actualUtils = await vi.importActual<typeof import('@engine/utils')>('@engine/utils');
      const G = createTestGameState();
      const raidCard = createTestCard({ gameCardId: 'raid-id', raidTargets: ['Target Name'] });
      const targetCard = createTestCard({
        gameCardId: 'target-id',
        name: 'Target Name',
        isRaided: true,
      });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockImplementation(actualUtils.isRaidTargetMatch);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).toBe(INVALID_MOVE);
      expect(effectResolver.canPlayCard).not.toHaveBeenCalled();
      expect(raidLogic.executeRaid).not.toHaveBeenCalled();
    });

    it('returns INVALID_MOVE when target is another raid character', async () => {
      const actualUtils = await vi.importActual<typeof import('@engine/utils')>('@engine/utils');
      const G = createTestGameState();
      const raidCard = createTestCard({ gameCardId: 'raid-id', raidTargets: ['Target Name'] });
      const targetCard = createTestCard({
        gameCardId: 'target-id',
        name: 'Target Name',
        raidTargets: ['Some Other Name'],
      });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockImplementation(actualUtils.isRaidTargetMatch);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).toBe(INVALID_MOVE);
      expect(effectResolver.canPlayCard).not.toHaveBeenCalled();
      expect(raidLogic.executeRaid).not.toHaveBeenCalled();
    });

    it('records playedCard event with apCostPaid: 1 for standard raid play', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({
        gameCardId: 'raid-id',
        apCost: 1,
        raidTargets: ['Target Name'],
      });
      const targetCard = createTestCard({ gameCardId: 'target-id', name: 'Target Name' });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).not.toBe(INVALID_MOVE);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'playedCard',
          cardId: 'raid-id',
          isRaid: true,
          apCostPaid: 1,
        }),
      );
    });

    it('records playedCard event with apCostPaid: 0 when raid AP cost is reduced to 0', () => {
      const G = createTestGameState();
      const raidCard = createTestCard({
        gameCardId: 'raid-id',
        apCost: 1,
        raidTargets: ['Target Name'],
      });
      const targetCard = createTestCard({ gameCardId: 'target-id', name: 'Target Name' });
      G.playerField.hand = [raidCard];
      G.playerField.frontLine = [targetCard];

      vi.mocked(utils.isRaidTargetMatch).mockReturnValue(true);
      vi.mocked(effectResolver.canPlayCard).mockReturnValue(true);
      const quoteSpy = vi.spyOn(playCost, 'quotePlayCost').mockReturnValue({
        cost: { apCost: 0, energyCost: 0 },
        cardId: 'raid-id',
        printedRequiredEnergy: 0,
        effects: [],
      });

      const result = moves.raidCard(G, '0', {
        handCardId: 'raid-id',
        targetCardId: 'target-id',
        targetZone: 'frontLine',
      });

      expect(result).not.toBe(INVALID_MOVE);
      expect(atoms.payAp).toHaveBeenCalledWith(G.playerField, 0);
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'playedCard',
          cardId: 'raid-id',
          isRaid: true,
          apCostPaid: 0,
        }),
      );
      quoteSpy.mockRestore();
    });
  });
});
