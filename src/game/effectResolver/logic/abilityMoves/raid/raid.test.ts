import { Card, GameState } from '@core-types';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { findRaidTarget } from './findRaidTarget';
import { validateRaidTarget } from './validateRaidTarget';
import { getLegalRaidTargetIds, orchestrateRaidTarget } from './orchestrateRaidTarget';
import { executeRaid } from './executeRaid';

// Import modules to mock
import * as stackTopology from '../../../../movement/stackTopology';
import * as trigger from '../../triggerAbility';
import { createTestCard, createTestGameState } from '../../../../test/factories';

// Mock engine dependencies
vi.mock('../../../../movement/stackTopology', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../movement/stackTopology')>();
  return { ...actual, performRaid: vi.fn() };
});
vi.mock('../../../mutators/updateEnergyAvailable', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../mutators/updateEnergyAvailable')>();
  return { ...actual, updateEnergyAvailable: vi.fn() };
});
vi.mock('../../../mutators/queueAbilityInstance', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../mutators/queueAbilityInstance')>();
  return { ...actual, queueAbilityInstance: vi.fn() };
});
vi.mock('../../triggerAbility', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../triggerAbility')>();
  return { ...actual, triggerAbilities: vi.fn() };
});
vi.mock('../../pendingAbility/resolvePendingAbilityQueue', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../pendingAbility/resolvePendingAbilityQueue')>();
  return { ...actual, resolvePendingAbilityQueue: vi.fn() };
});

// Mock types
const mockCard = (id: string, raidTargets: string[] = []): Card =>
  createTestCard({
    gameCardId: id,
    raidTargets,
    name: 'Test Card',
    cardNumber: id,
    color: 'yellow',
    power: 1000,
    apCost: 1,
    isRaided: false,
    raidedCard: undefined,
    restForDuration: 0,
  });

const mockGameState = (): GameState =>
  createTestGameState({
    playerId: '0',
    playerField: {
      frontLine: [],
      energyLine: [],
      hand: [],
      deck: [],
      removal: [],
      sidelined: [],
      apLine: [],
      energyAvailable: 0,
      apAvailable: 0,
      life: [],
    },
    playerTwoField: {
      frontLine: [],
      energyLine: [],
      hand: [],
      deck: [],
      removal: [],
      sidelined: [],
      apLine: [],
      energyAvailable: 0,
      apAvailable: 0,
      life: [],
    },
    activeResolution: {
      playerId: '0',
      sourceCardId: 'source-1',
      ability: { id: 'test-ability', timing: 'onPlayed', description: 'test', actions: [] },
      actionIndex: 0,
      targets: ['target-1'],
    },
    pendingAbilities: [],
    turnHistory: {
      sidelinedThisTurn: false,
      canMoveCards: true,
      canApDraw: true,
      cardsSidelinedByAbility: [],
      opponentSidelinedThisTurn: false,
      attackCount: {},
      blockCount: {},
      events: [],
      usedAbilities: [],
      usedNamedAbilities: [],
      processedEventCount: 0,
    },
  });

describe('Raid Logic Decomposed', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('findRaidTarget', () => {
    it('should find both source raid card and target card info', () => {
      const G = mockGameState();
      const source = mockCard('source-1');
      const target = mockCard('target-1');
      G.playerField.hand = [source];
      G.playerField.frontLine = [target];

      const result = findRaidTarget(G, 'source-1', 'target-1');

      expect(result.raidCard?.gameCardId).toBe('source-1');
      expect(result.targetCard?.gameCardId).toBe('target-1');
      expect(result.targetInfo?.zone).toBe('frontLine');
      expect(result.targetCardIndex).toBe(0);
    });

    it('should return nulls if IDs are not found', () => {
      const G = mockGameState();
      const result = findRaidTarget(G, 'invalid', 'invalid');
      expect(result.raidCard).toBeNull();
      expect(result.targetCard).toBeNull();
    });
  });

  describe('getLegalRaidTargetIds', () => {
    it('uses the pending Raid card rather than stale deck-window target metadata', () => {
      const G = mockGameState();
      const raidCard = {
        ...mockCard('deck-window-raider', ['Raid Base']),
        name: 'Deck window raider',
      };
      const raidBase = {
        ...mockCard('real-raid-base'),
        name: 'Raid Base',
      };
      const lookedCard = mockCard('looked-card');
      G.playerField.hand = [raidCard];
      G.playerField.energyLine = [raidBase];
      G.activeResolution = {
        ...G.activeResolution!,
        validTargets: [lookedCard.gameCardId],
      };
      G.pendingPlayCard = {
        cardId: raidCard.gameCardId,
        playerId: '0',
        resting: false,
        playMode: 'effect',
        fromZone: 'deck',
        isRaid: true,
      };

      expect(getLegalRaidTargetIds(G, '0')).toEqual([raidBase.gameCardId]);
    });
  });

  describe('validateRaidTarget', () => {
    it('should validate correctly for a matching target', () => {
      const raidCard = mockCard('source-1', ['target-1']);
      const targetCard = mockCard('target-1');
      const targetInfo = { zone: 'frontLine', playerId: '0' };

      const result = validateRaidTarget(raidCard, targetCard, targetInfo, '0');
      expect(result).toBe(true);
    });

    it('validates structured affinity raid targets', () => {
      const raidCard = createTestCard({
        ...mockCard('source-1'),
        raidTargets: [],
        raidTargetRestrictions: [{ type: 'character', affinity: 'Four Sample Weapons' }],
      });
      const targetCard = createTestCard({
        ...mockCard('target-1'),
        affinities: 'Order of the Silver Guard/Four Sample Weapons',
      });
      const targetInfo = { zone: 'frontLine', playerId: '0' };

      const result = validateRaidTarget(raidCard, targetCard, targetInfo, '0');
      expect(result).toBe(true);
    });

    it('should return INVALID_MOVE if player IDs do not match', () => {
      const raidCard = mockCard('source-1', ['target-1']);
      const targetCard = mockCard('target-1');
      const targetInfo = { zone: 'frontLine', playerId: '1' };

      const result = validateRaidTarget(raidCard, targetCard, targetInfo, '0');
      expect(result).toBe('INVALID_MOVE');
    });

    it('should return INVALID_MOVE for invalid zones', () => {
      const raidCard = mockCard('source-1', ['target-1']);
      const targetCard = mockCard('target-1');
      const targetInfo = { zone: 'hand', playerId: '0' };

      const result = validateRaidTarget(raidCard, targetCard, targetInfo, '0');
      expect(result).toBe('INVALID_MOVE');
    });
  });

  describe('orchestrateRaidTarget', () => {
    it('dispatches queued stepped Raid triggers for the original base', () => {
      const G = mockGameState();
      const base = createTestCard({
        gameCardId: 'base',
        name: 'Base',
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
      const target = createTestCard({
        gameCardId: 'old-top',
        name: 'Old Top',
        isRaided: true,
        raidedCard: base.gameCardId,
        cardsUnder: [base],
      });
      const source = createTestCard({ gameCardId: 'source-1', steppedRaidTargets: ['Old Top'] });
      G.playerField.hand = [source];
      G.playerField.frontLine = [target];
      const result = orchestrateRaidTarget(G, '0', target.gameCardId, '0');
      expect(result).not.toBe('INVALID_MOVE');
      expect(trigger.triggerAbilities).toHaveBeenCalledWith(
        G,
        'whenRaidedOn',
        expect.objectContaining({
          triggeringCardId: base.gameCardId,
          causeCardId: source.gameCardId,
          triggeringCardPreviousState: base,
        }),
        undefined,
        [base],
        true,
      );
      expect(trigger.triggerAbilities).toHaveBeenCalledWith(
        G,
        'onPlayed',
        expect.objectContaining({ triggeringCardId: source.gameCardId }),
        undefined,
        [],
        true,
      );
    });

    it('should coordinate the raid flow', () => {
      const G = mockGameState();
      const source = mockCard('source-1', ['target-1']);
      const target = mockCard('target-1');
      G.playerField.hand = [source];
      G.playerField.frontLine = [target];

      orchestrateRaidTarget(G, '0', 'target-1', '0');

      expect(vi.mocked(stackTopology.performRaid)).toHaveBeenCalled();
      expect(vi.mocked(trigger.triggerAbilities)).toHaveBeenCalled();
    });

    it('coordinates trigger Raid with structured affinity raid targets', () => {
      const G = mockGameState();
      const source = createTestCard({
        ...mockCard('source-1'),
        raidTargets: [],
        raidTargetRestrictions: [{ type: 'character', affinity: 'Four Sample Weapons' }],
      });
      const target = createTestCard({
        ...mockCard('target-1'),
        affinities: 'Order of the Silver Guard/Four Sample Weapons',
      });
      G.playerField.sidelined = [source];
      G.playerField.frontLine = [target];
      G.pendingPlayCard = {
        cardId: 'source-1',
        resting: false,
        playerId: '0',
        playMode: 'effect',
        fromZone: 'sidelined',
        isRaid: true,
        resolutionDecision: { decisionId: 'trigger-raid', revision: 0 },
      };
      G.activeResolution = {
        playerId: '0',
        sourceCardId: 'trigger-source',
        ability: { id: 'trigger-raid', timing: 'onTrigger', description: 'test', actions: [] },
        actionIndex: 0,
      };

      const result = orchestrateRaidTarget(
        G,
        '0',
        'target-1',
        '0',
        G.pendingPlayCard.resolutionDecision,
      );

      expect(result).not.toBe('INVALID_MOVE');
      expect(vi.mocked(stackTopology.performRaid)).toHaveBeenCalled();
    });

    it('retains queued effect-play provenance through Raid on-play and movement history', () => {
      const G = mockGameState();
      const raidCard = mockCard('queued-raid', ['raid-target']);
      const target = mockCard('raid-target');
      const cause = {
        category: 'ability' as const,
        sourceCardId: 'raid-source',
        sourcePlayerId: '0',
        sourceAbilityId: 'raid-source-main',
      };
      G.playerField.sidelined = [raidCard];
      G.playerField.frontLine = [target];
      G.pendingPlayCard = {
        cardId: raidCard.gameCardId,
        resting: false,
        playerId: '0',
        playMode: 'effect',
        fromZone: 'sidelined',
        isRaid: true,
        zoneChangeCause: cause,
        resolutionDecision: { decisionId: 'queued-raid-placement', revision: 0 },
      };

      orchestrateRaidTarget(G, '0', target.gameCardId, '0', G.pendingPlayCard.resolutionDecision);

      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'movedToZone',
          cardId: raidCard.gameCardId,
          from: 'sidelined',
          to: 'frontLine',
          zoneChangeCause: cause,
        }),
      );
      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'playedCard',
          cardId: raidCard.gameCardId,
          zone: 'frontLine',
        }),
      );
      expect(G.activeResolution?.lastMovedCardId).toBe(raidCard.gameCardId);
      expect(G.activeResolution?.lastActionResultCount).toBe(1);
      expect(vi.mocked(trigger.triggerAbilities)).toHaveBeenCalledWith(
        G,
        'onPlayed',
        expect.objectContaining({
          previousZone: 'sidelined',
          previousPlayerId: '0',
          zoneChangeCause: cause,
        }),
        undefined,
      );
    });

    it('records a playedCard event for queued Raid without provenance', () => {
      const G = mockGameState();
      const raidCard = mockCard('queued-raid-no-cause', ['raid-target-no-cause']);
      const target = mockCard('raid-target-no-cause');
      G.playerField.sidelined = [raidCard];
      G.playerField.frontLine = [target];
      G.pendingPlayCard = {
        cardId: raidCard.gameCardId,
        resting: false,
        playerId: '0',
        playMode: 'effect',
        fromZone: 'sidelined',
        isRaid: true,
        resolutionDecision: { decisionId: 'queued-raid-no-cause', revision: 0 },
      };

      orchestrateRaidTarget(G, '0', target.gameCardId, '0', G.pendingPlayCard.resolutionDecision);

      expect(G.turnHistory.events).toContainEqual(
        expect.objectContaining({
          type: 'playedCard',
          cardId: raidCard.gameCardId,
          playerId: '0',
          zone: 'frontLine',
          cardType: raidCard.type,
          isRaid: true,
          cardSnapshot: expect.objectContaining({ name: raidCard.name, type: raidCard.type }),
          originalSourceZone: 'sidelined',
        }),
      );
      expect(G.turnHistory.events.some((event) => event.type === 'movedToZone')).toBe(false);
    });

    it('rejects an effect Raid into Energy Line before pending cost or source mutation', () => {
      const G = mockGameState();
      const source = createTestCard({
        ...mockCard('source-1', ['target-1']),
        prohibitedFieldEntryZones: ['energyLine'],
      });
      const target = mockCard('target-1');
      G.playerField.hand = [source];
      G.playerField.energyLine = [target];
      G.playerField.apAvailable = 2;
      G.pendingPlayCard = {
        cardId: 'source-1',
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        isRaid: true,
        paySelectedCardCost: true,
        resolutionDecision: { decisionId: 'prohibited-raid', revision: 0 },
      };
      G.activeResolution!.lastActionResultCount = 1;

      const result = orchestrateRaidTarget(
        G,
        '0',
        'target-1',
        '0',
        G.pendingPlayCard.resolutionDecision,
      );

      expect(result).toBe('INVALID_MOVE');
      expect(vi.mocked(stackTopology.performRaid)).not.toHaveBeenCalled();
      expect(G.playerField.apAvailable).toBe(2);
      expect(G.playerField.hand).toEqual([source]);
      expect(G.playerField.energyLine).toEqual([target]);
      expect(G.pendingPlayCard).toEqual(expect.objectContaining({ cardId: 'source-1' }));
      expect(G.activeResolution?.lastActionResultCount).toBe(0);
    });

    it('does not mutate when executeRaid is called directly for a prohibited Energy Line entry', () => {
      const G = mockGameState();
      const source = createTestCard({
        ...mockCard('source-1', ['target-1']),
        prohibitedFieldEntryZones: ['energyLine'],
      });
      const target = mockCard('target-1');
      G.playerField.hand = [source];
      G.playerField.energyLine = [target];

      executeRaid(G, G.playerField, '0', source, target, 'energyLine', 0, 'source-1', '0');

      expect(vi.mocked(stackTopology.performRaid)).not.toHaveBeenCalled();
      expect(G.playerField.hand).toEqual([source]);
      expect(G.playerField.energyLine).toEqual([target]);
    });

    it('allows an onTrigger raid to target a card with a raidTarget replacement effect', () => {
      const G = mockGameState();
      const source = mockCard('source-1', ['Some Other Target']);
      const target = createTestCard({
        ...mockCard('replacement-target'),
        abilities: [
          {
            id: 'replacement-target-continuous-raidTarget',
            timing: 'continuous',
            actions: [{ type: 'replacementEffect', effectType: 'raidTarget' }],
          },
        ],
      });
      G.playerField.sidelined = [source];
      G.playerField.frontLine = [target];
      G.pendingPlayCard = {
        cardId: 'source-1',
        resting: false,
        playerId: '0',
        playMode: 'effect',
        fromZone: 'sidelined',
        isRaid: true,
        resolutionDecision: { decisionId: 'replacement-raid', revision: 0 },
      };
      G.activeResolution = {
        playerId: '0',
        sourceCardId: 'replacement-source',
        ability: { id: 'trigger-raid', timing: 'onTrigger', description: 'test', actions: [] },
        actionIndex: 0,
      };

      const result = orchestrateRaidTarget(
        G,
        '0',
        'replacement-target',
        '0',
        G.pendingPlayCard.resolutionDecision,
      );

      expect(result).not.toBe('INVALID_MOVE');
      expect(vi.mocked(stackTopology.performRaid)).toHaveBeenCalled();
    });
  });
});
