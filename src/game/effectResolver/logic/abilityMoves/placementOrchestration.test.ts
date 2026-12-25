import { beforeEach, describe, it, expect, vi } from 'vitest';
import {
  orchestrateConfirmAbilityTargets,
  resolveCardPlacement,
  cancelPendingPlayCard,
  replaceFieldCard,
  cancelFieldReplacement,
} from './placementOrchestration';
import { createTestCard, createTestGameState } from '../../../test/factories';
import { confirmAbilityTargets } from '../confirmAbilityTargets';
import { playCardLogic } from '../../mutators/playCardLogic';
import { settlePendingPlayCardCost } from '../settlePendingPlayCardCost';
import { requireFrontLineCapacityCorrection } from '../../../movement/placement';

vi.mock('../confirmAbilityTargets', () => ({
  confirmAbilityTargets: vi.fn(),
}));

vi.mock('../../mutators/playCardLogic', () => ({
  playCardLogic: vi.fn(),
}));

vi.mock('../settlePendingPlayCardCost', () => ({
  settlePendingPlayCardCost: vi.fn(() => true),
}));

vi.mock('../pendingAbility/resolvePendingAbilityQueue', () => ({
  resolvePendingAbilityQueue: vi.fn(() => ({ status: 'COMPLETE', playerId: '0' })),
}));

describe('placementOrchestration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(settlePendingPlayCardCost).mockReturnValue(true);
  });

  describe('orchestrateConfirmAbilityTargets', () => {
    it('should call confirmAbilityTargets', () => {
      const G = createTestGameState();
      orchestrateConfirmAbilityTargets(G, '0');
      expect(confirmAbilityTargets).toHaveBeenCalledWith(G, '0');
    });
  });

  describe('resolveCardPlacement', () => {
    it('rejects a stale alternate placement continuation before playing the hand card', () => {
      const source = createTestCard({ gameCardId: 'source' });
      const card = createTestCard({ gameCardId: 'alternate' });
      const G = createTestGameState({
        activeResolution: {
          actionIndex: 1,
          playerId: '0',
          sourceCardId: 'different-source',
          ability: {
            id: 'different-ability',
            timing: 'onPlayed',
            description: 'different',
            actions: [],
          },
        },
      });
      G.playerField.frontLine = [source];
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        fieldPlacementContinuation: {
          actionIndex: 0,
          abilityId: 'original-ability',
          sourceCardId: 'original-source',
          resolverPlayerId: '0',
          remainingTargetIds: [],
          runningCount: 0,
          targetZone: 'energyLine',
          requestedDestination: 'energyLine',
          moveSourceCardId: 'original-source',
          faceUpTopCard: false,
          movementBatchId: 'stale',
        },
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
      expect(G.playerField.hand).toEqual([card]);
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('should return INVALID_MOVE if no pendingPlayCard', () => {
      const G = createTestGameState();
      const result = resolveCardPlacement(G, '0', 'frontLine');
      expect(result).toBe('INVALID_MOVE');
    });

    it('rejects a prohibited Energy Line placement before cost settlement or replacement state', () => {
      const G = createTestGameState();
      const card = createTestCard({
        gameCardId: 'no-energy-placement',
        prohibitedFieldEntryZones: ['energyLine'],
      });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };

      const result = resolveCardPlacement(G, '0', 'energyLine');

      expect(result).toBe('INVALID_MOVE');
      expect(G.pendingPlayCard).toMatchObject({ cardId: card.gameCardId });
      expect(settlePendingPlayCardCost).not.toHaveBeenCalled();
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('rejects a legal field line that the resolver did not declare as a destination', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'front-only' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        validDestinations: ['frontLine'],
      };

      expect(resolveCardPlacement(G, '0', 'energyLine')).toBe('INVALID_MOVE');
      expect(settlePendingPlayCardCost).not.toHaveBeenCalled();
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('rejects provenance-bearing placement when the resolver omitted destinations', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'missing-provenance-destination' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        replacementProvenance: {
          family: 'triggerSubstitution',
          decisionId: 'replacement-decision',
          revision: 1,
          ownerId: '0',
          equivalenceGroupId: 'replacement-group',
          selectedChoiceId: 'replacement-choice',
        },
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
      expect(settlePendingPlayCardCost).not.toHaveBeenCalled();
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('should place card if line has space', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'target' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: 'target',
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };

      resolveCardPlacement(G, '0', 'frontLine');

      expect(playCardLogic).toHaveBeenCalledWith(G, '0', 'target', 'frontLine', 'hand', {
        restForDuration: 0,
        triggerOnPlayed: true,
      });
      expect(G.pendingPlayCard).toBeUndefined();
    });

    it('passes explicit on-play suppression through placement', () => {
      const G = createTestGameState();
      const card = createTestCard({ gameCardId: 'target' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: 'target',
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        triggerOnPlayed: false,
      };

      resolveCardPlacement(G, '0', 'frontLine');

      expect(playCardLogic).toHaveBeenCalledWith(G, '0', 'target', 'frontLine', 'hand', {
        restForDuration: 0,
        triggerOnPlayed: false,
      });
    });

    it('records a queued play only after placement succeeds', () => {
      const G = createTestGameState({
        activeResolution: {
          correlationId: 'agent b-resolution',
          sourceCardId: 'agent b-source',
          ability: { id: 'agent b-when-played', timing: 'onPlayed', actions: [] },
          savedActionResults: { played: [] },
        },
      });
      const card = createTestCard({ gameCardId: 'queued-card' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: true,
        fromZone: 'hand',
        saveResultAs: 'played',
        savedResultOwner: {
          correlationId: 'agent b-resolution',
          sourceCardId: 'agent b-source',
          abilityId: 'agent b-when-played',
        },
      };
      vi.mocked(playCardLogic).mockImplementation(() => {
        G.playerField.frontLine.push(card);
        return true;
      });

      resolveCardPlacement(G, '0', 'frontLine');

      expect(G.activeResolution?.savedActionResults?.played).toEqual([card.gameCardId]);
    });

    it('does not record a queued play when placement fails', () => {
      const G = createTestGameState({
        activeResolution: {
          correlationId: 'agent b-resolution',
          sourceCardId: 'agent b-source',
          ability: { id: 'agent b-when-played', timing: 'onPlayed', actions: [] },
          savedActionResults: { played: [] },
        },
      });
      const card = createTestCard({ gameCardId: 'queued-card-failed' });
      G.playerField.hand = [card];
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: true,
        fromZone: 'hand',
        saveResultAs: 'played',
        savedResultOwner: {
          correlationId: 'agent b-resolution',
          sourceCardId: 'agent b-source',
          abilityId: 'agent b-when-played',
        },
      };

      resolveCardPlacement(G, '0', 'frontLine');

      expect(G.activeResolution?.savedActionResults?.played).toEqual([]);
    });

    it('passes persisted provenance through a manual placement and falls back to resolution', () => {
      const G = createTestGameState({
        activeResolution: { playerId: '0', sourceCardId: 'manual-source' },
      });
      const source = createTestCard({ gameCardId: 'manual-source' });
      const card = createTestCard({ gameCardId: 'manual-card' });
      G.playerField.frontLine = [source];
      G.resolution = [card];
      const zoneChangeCause = {
        category: 'ability' as const,
        sourceCardId: source.gameCardId,
        sourcePlayerId: '0',
        sourceAbilityId: 'manual-source-main',
      };
      G.pendingPlayCard = {
        cardId: card.gameCardId,
        playerId: '0',
        resting: false,
        zoneChangeCause,
      };

      resolveCardPlacement(G, '0', 'frontLine');

      expect(playCardLogic).toHaveBeenCalledWith(
        G,
        '0',
        card.gameCardId,
        'frontLine',
        'resolution',
        {
          restForDuration: 0,
          triggerOnPlayed: true,
          destinationZone: undefined,
          zoneChangeCause,
        },
      );
    });

    it('should return NEEDS_REPLACEMENT if line is full', () => {
      const G = createTestGameState();
      G.playerField.frontLine = Array(4)
        .fill(null)
        .map((_, i) => createTestCard({ gameCardId: `c${i}` }));
      G.playerField.hand = [createTestCard({ gameCardId: 'new' })];
      G.pendingPlayCard = {
        cardId: 'new',
        playerId: '0',
        resting: false,
        resolutionDecision: { decisionId: 'placement-a', revision: 5 },
      };

      const result = resolveCardPlacement(G, '0', 'frontLine');

      expect(result).toBe('NEEDS_REPLACEMENT');
      expect(G.pendingPlayCard?.targetZone).toBe('frontLine');
      expect(G.pendingPlayCard?.resolutionDecision).toEqual({
        decisionId: 'placement-a',
        revision: 6,
      });
    });

    it('rejects a Site before offering front-line replacement', () => {
      const G = createTestGameState();
      const site = createTestCard({ gameCardId: 'site', type: 'site' });
      G.playerField.hand = [site];
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}` }),
      );
      G.pendingPlayCard = { cardId: 'site', playerId: '0', resting: false, fromZone: 'hand' };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
      expect(G.pendingPlayCard?.targetZone).toBeUndefined();
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('uses the pending card front-line limit reduction when checking placement space', () => {
      const G = createTestGameState();
      G.playerField.frontLine = Array(3)
        .fill(null)
        .map((_, i) => createTestCard({ gameCardId: `front-${i}` }));
      G.playerField.hand = [
        createTestCard({
          gameCardId: 'colossal',
          abilities: [
            {
              id: 'front-line-limit',
              timing: 'continuous',
              actions: [
                {
                  type: 'modifyFrontLineLimit',
                  amount: -1,
                  conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
                },
              ],
            },
          ],
        }),
      ];
      G.pendingPlayCard = {
        cardId: 'colossal',
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };

      const result = resolveCardPlacement(G, '0', 'frontLine');

      expect(result).toBe('NEEDS_REPLACEMENT');
      expect(G.pendingPlayCard?.targetZone).toBe('frontLine');
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('allows a field movement replacement for a card restricted to Raid play', () => {
      const G = createTestGameState();
      const movingCard = createTestCard({
        gameCardId: 'raid-only-moving',
        playRestrictions: [{ zone: 'any', source: 'normal', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}` }),
      );
      G.playerField.energyLine = [movingCard];
      G.pendingPlayCard = {
        placementKind: 'movement',
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'energyLine',
        targetZone: 'frontLine',
        resolutionDecision: { decisionId: 'movement-replacement', revision: 0 },
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('NEEDS_REPLACEMENT');
    });

    it('ignores source and field-owned play restrictions during field movement', () => {
      const G = createTestGameState();
      const movingCard = createTestCard({
        gameCardId: 'raid-source-moving',
        name: 'Raid Source Moving',
        playRestrictions: [{ zone: 'any', source: 'raid', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = [
        createTestCard({
          gameCardId: 'field-play-rule',
          fieldPlayRestrictions: [{ name: 'Raid Source Moving' }],
        }),
        ...Array.from({ length: 3 }, (_, index) =>
          createTestCard({ gameCardId: `front-${index}-field-rule` }),
        ),
      ];
      G.playerField.energyLine = [movingCard];
      G.pendingPlayCard = {
        placementKind: 'movement',
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'energyLine',
        targetZone: 'frontLine',
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('NEEDS_REPLACEMENT');
    });

    it('still rejects normal placement of a card restricted to Raid play', () => {
      const G = createTestGameState();
      const raidOnlyCard = createTestCard({
        gameCardId: 'raid-only-normal-play',
        playRestrictions: [{ zone: 'any', source: 'normal', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}` }),
      );
      G.playerField.hand = [raidOnlyCard];
      G.pendingPlayCard = {
        cardId: raidOnlyCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    });

    it('keeps Raid placement restrictions active for a Raid card', () => {
      const G = createTestGameState();
      const raidOnlyCard = createTestCard({
        gameCardId: 'raid-only-placement',
        playRestrictions: [{ zone: 'any', source: 'normal', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}` }),
      );
      G.playerField.hand = [raidOnlyCard];
      G.pendingPlayCard = {
        cardId: raidOnlyCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        isRaid: true,
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('NEEDS_REPLACEMENT');
    });

    it('rejects a Raid placement from hand when its Raid source restriction fails', () => {
      const G = createTestGameState();
      const raidRestrictedCard = createTestCard({
        gameCardId: 'raid-source-restricted',
        playRestrictions: [{ zone: 'any', source: 'raid', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}-raid-source` }),
      );
      G.playerField.hand = [raidRestrictedCard];
      G.pendingPlayCard = {
        cardId: raidRestrictedCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'hand',
        isRaid: true,
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    });

    it('still rejects field movement against an intrinsic destination restriction', () => {
      const G = createTestGameState();
      const movingCard = createTestCard({
        gameCardId: 'frontline-restricted-moving',
        playRestrictions: [{ zone: 'frontLine', conditions: [{ type: 'never' }] }],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}` }),
      );
      G.playerField.energyLine = [movingCard];
      G.pendingPlayCard = {
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'energyLine',
        targetZone: 'frontLine',
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    });

    it('still rejects field movement against a prohibited field entry zone', () => {
      const G = createTestGameState();
      const movingCard = createTestCard({
        gameCardId: 'prohibited-frontline-moving',
        prohibitedFieldEntryZones: ['frontLine'],
      });
      G.playerField.frontLine = Array.from({ length: 4 }, (_, index) =>
        createTestCard({ gameCardId: `front-${index}-prohibited-entry` }),
      );
      G.playerField.energyLine = [movingCard];
      G.pendingPlayCard = {
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: false,
        fromZone: 'energyLine',
        targetZone: 'frontLine',
      };

      expect(resolveCardPlacement(G, '0', 'frontLine')).toBe('INVALID_MOVE');
    });

    it('marks a saved-result pending play as consumed after successful placement', () => {
      const G = createTestGameState({
        activeResolution: {
          phase: 'ITERATING_ACTIONS',
          playerId: '0',
          savedActionResults: {
            chosen: ['target', 'other'],
          },
        },
      });
      const card = createTestCard({ gameCardId: 'target' });
      G.playerField.sidelined = [card];
      G.pendingPlayCard = {
        cardId: 'target',
        playerId: '0',
        resting: true,
        fromZone: 'sidelined',
        savedResultKey: 'chosen',
      };

      vi.mocked(playCardLogic).mockImplementation((state, _playerId, cardId) => {
        state.playerField.sidelined = state.playerField.sidelined.filter(
          (entry) => entry.gameCardId !== cardId,
        );
        state.playerField.frontLine.push(card);
        return false;
      });

      resolveCardPlacement(G, '0', 'frontLine');

      expect(G.activeResolution?.consumedSavedActionResults?.chosen).toEqual(['target']);
    });
  });

  describe('replaceFieldCard', () => {
    it('rejects a stale field-move continuation before removing the selected card', () => {
      const displaced = createTestCard({ gameCardId: 'displaced' });
      const moving = createTestCard({ gameCardId: 'moving' });
      const G = createTestGameState({
        activeResolution: {
          actionIndex: 1,
          playerId: '0',
          sourceCardId: 'different-source',
          ability: {
            id: 'different-ability',
            timing: 'onPlayed',
            description: 'different',
            actions: [],
          },
        },
      });
      G.playerField.frontLine = [moving];
      G.playerField.energyLine = [displaced];
      G.pendingPlayCard = {
        cardId: moving.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'energyLine',
        fromZone: 'frontLine',
        resolutionDecision: { decisionId: 'stale-continuation', revision: 0 },
        fieldPlacementContinuation: {
          actionIndex: 0,
          abilityId: 'original-ability',
          sourceCardId: 'original-source',
          resolverPlayerId: '0',
          remainingTargetIds: [],
          runningCount: 0,
          targetZone: 'energyLine',
          requestedDestination: 'energyLine',
          moveSourceCardId: 'original-source',
          faceUpTopCard: false,
          movementBatchId: 'stale',
        },
      };

      expect(replaceFieldCard(G, displaced.gameCardId, G.pendingPlayCard.resolutionDecision)).toBe(
        'INVALID_MOVE',
      );
      expect(G.playerField.energyLine).toEqual([displaced]);
      expect(G.playerField.frontLine).toEqual([moving]);
      expect(G.playerField.removal).toEqual([]);
    });

    it('rejects stale replace and cancel callbacks without mutating the pending replacement', () => {
      const oldCard = createTestCard({ gameCardId: 'old' });
      const newCard = createTestCard({ gameCardId: 'new' });
      const G = createTestGameState();
      G.playerField.frontLine = [oldCard];
      G.playerField.hand = [newCard];
      G.pendingPlayCard = {
        cardId: newCard.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'frontLine',
        resolutionDecision: { decisionId: 'replacement-b', revision: 0 },
      };
      const before = structuredClone(G);

      expect(
        replaceFieldCard(G, oldCard.gameCardId, { decisionId: 'replacement-a', revision: 0 }),
      ).toBe('INVALID_MOVE');
      expect(G).toEqual(before);
      expect(cancelFieldReplacement(G, { decisionId: 'replacement-a', revision: 0 })).toBe(
        'INVALID_MOVE',
      );
      expect(G).toEqual(before);
    });

    it('rejects cancellation of a mandatory battle-loss field replacement', () => {
      const G = createTestGameState();
      const movingCard = createTestCard({ gameCardId: 'battle-mover' });
      G.playerField.frontLine = [movingCard];
      G.pendingPlayCard = {
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: true,
        fromZone: 'frontLine',
        targetZone: 'energyLine',
        zoneChangeCause: { category: 'battle' },
        resolutionDecision: { decisionId: 'battle-replacement', revision: 0 },
      };
      const before = structuredClone(G);

      expect(cancelFieldReplacement(G, G.pendingPlayCard.resolutionDecision)).toBe('INVALID_MOVE');
      expect(G).toEqual(before);
    });

    it('clears a resumed capacity correction that is already satisfied', () => {
      const G = createTestGameState();
      G.playerField.frontLine = ['first', 'second', 'third', 'fourth', 'extra'].map((gameCardId) =>
        createTestCard({ gameCardId }),
      );
      requireFrontLineCapacityCorrection(G, '0', 'first');
      const decision = G.pendingPlayCard!.resolutionDecision;
      G.playerField.frontLine.pop();
      expect(replaceFieldCard(G, 'first', decision)).toMatchObject({ status: 'COMPLETE' });
      expect(G.pendingPlayCard).toBeUndefined();
      expect(G.playerField.frontLine).toHaveLength(4);
      expect(G.playerField.removal).toHaveLength(0);
    });

    it('keeps a front-line capacity correction mandatory and rechecks after each removal', () => {
      const G = createTestGameState();
      const limiter = createTestCard({
        gameCardId: 'limiter',
        abilities: [
          {
            id: 'reduce-limit',
            timing: 'continuous',
            actions: [{ type: 'modifyFrontLineLimit', amount: -2 }],
          },
        ],
      });
      G.playerField.frontLine = [
        createTestCard({ gameCardId: 'first' }),
        createTestCard({ gameCardId: 'second' }),
        createTestCard({ gameCardId: 'third' }),
        limiter,
      ];
      const waiting = { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId: '0' };
      expect(requireFrontLineCapacityCorrection(G, '0', limiter.gameCardId)).toEqual(waiting);
      const firstDecision = G.pendingPlayCard!.resolutionDecision;

      expect(cancelFieldReplacement(G, firstDecision)).toBe('INVALID_MOVE');
      expect(replaceFieldCard(G, 'first', firstDecision)).toEqual(waiting);
      const nextDecision = G.pendingPlayCard!.resolutionDecision;
      expect(replaceFieldCard(G, 'second', firstDecision)).toBe('INVALID_MOVE');
      expect(replaceFieldCard(G, 'second', nextDecision)).toMatchObject({ status: 'COMPLETE' });
      expect(G.playerField.frontLine.map(({ gameCardId }) => gameCardId)).toEqual([
        'third',
        'limiter',
      ]);
      expect(G.playerField.removal.map(({ gameCardId }) => gameCardId)).toEqual([
        'first',
        'second',
      ]);
    });

    it('rejects cancellation for a field move replacement', () => {
      const movingCard = createTestCard({ gameCardId: 'moving' });
      const displacedCard = createTestCard({ gameCardId: 'displaced' });
      const G = createTestGameState();
      G.playerField.frontLine = [movingCard];
      G.playerField.energyLine = [displacedCard];
      G.pendingPlayCard = {
        placementKind: 'movement',
        cardId: movingCard.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'energyLine',
        fromZone: 'frontLine',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: 'opponent-source',
          sourcePlayerId: '1',
        },
        resolutionDecision: { decisionId: 'forced-field-move', revision: 0 },
      };
      const before = structuredClone(G);

      expect(cancelFieldReplacement(G, G.pendingPlayCard.resolutionDecision)).toBe('INVALID_MOVE');
      expect(G).toEqual(before);
    });

    it.each(['replace', 'cancel'])(
      'settles a pending move that became illegal before %s without displacing a card',
      (decision) => {
        const G = createTestGameState();
        const moving = createTestCard({
          gameCardId: 'blocked-after-prompt',
          prohibitedFieldEntryZones: ['energyLine'],
        });
        const resident = createTestCard({ gameCardId: 'resident' });
        const token = { decisionId: 'blocked-field-move', revision: 0 };
        G.playerField.frontLine = [moving];
        G.playerField.energyLine = [resident];
        G.pendingPlayCard = {
          placementKind: 'movement',
          cardId: moving.gameCardId,
          playerId: '0',
          resting: false,
          targetZone: 'energyLine',
          fromZone: 'frontLine',
          resolutionDecision: token,
        };
        const result =
          decision === 'replace'
            ? replaceFieldCard(G, resident.gameCardId, token)
            : cancelFieldReplacement(G, token);
        expect(result).not.toBe('INVALID_MOVE');
        expect(G.pendingPlayCard).toBeUndefined();
        expect(G.playerField.frontLine).toEqual([moving]);
        expect(G.playerField.energyLine).toEqual([resident]);
        expect(G.playerField.removal).toEqual([]);
      },
    );

    it('should return INVALID_MOVE if no pendingPlayCard or targetZone', () => {
      const G = createTestGameState();
      const result = replaceFieldCard(G, 'any');
      expect(result).toBe('INVALID_MOVE');
    });

    it('should move replaced card to removal and place pending card', () => {
      const G = createTestGameState();
      const oldCard = createTestCard({ gameCardId: 'old' });
      const newCard = createTestCard({ gameCardId: 'new' });
      G.playerField.frontLine = [oldCard];
      G.playerField.hand = [newCard];
      G.pendingPlayCard = {
        cardId: 'new',
        playerId: '0',
        resting: false,
        targetZone: 'frontLine',
        fromZone: 'hand',
        resolutionDecision: { decisionId: 'replace-front', revision: 0 },
      };

      replaceFieldCard(G, 'old', G.pendingPlayCard.resolutionDecision);

      expect(G.playerField.frontLine).not.toContain(oldCard);
      expect(G.playerField.removal).toContain(oldCard);
      expect(playCardLogic).toHaveBeenCalledWith(G, '0', 'new', 'frontLine', 'hand', {
        restForDuration: 0,
        triggerOnPlayed: true,
      });
    });

    it('does not remove a field card when the pending placement is prohibited', () => {
      const G = createTestGameState();
      const oldCard = createTestCard({ gameCardId: 'replacement-target' });
      const prohibitedCard = createTestCard({
        gameCardId: 'no-energy-replacement',
        prohibitedFieldEntryZones: ['energyLine'],
      });
      G.playerField.energyLine = [oldCard];
      G.playerField.hand = [prohibitedCard];
      G.pendingPlayCard = {
        cardId: prohibitedCard.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'energyLine',
        fromZone: 'hand',
        resolutionDecision: { decisionId: 'replace-prohibited', revision: 0 },
      };

      const result = replaceFieldCard(G, oldCard.gameCardId, G.pendingPlayCard.resolutionDecision);

      expect(result).toBe('INVALID_MOVE');
      expect(G.playerField.energyLine).toEqual([oldCard]);
      expect(G.playerField.removal).toEqual([]);
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('should handle fromZone frontLine/energyLine without triggering onPlayed', () => {
      const G = createTestGameState();
      const oldCard = createTestCard({ gameCardId: 'old' });
      const movingCard = createTestCard({ gameCardId: 'moving' });
      G.playerField.energyLine = [oldCard];
      G.playerField.frontLine = [movingCard];

      G.pendingPlayCard = {
        placementKind: 'movement',
        cardId: 'moving',
        playerId: '0',
        resting: true,
        targetZone: 'energyLine',
        fromZone: 'frontLine', // New case
        resolutionDecision: { decisionId: 'replace-energy', revision: 0 },
      };

      replaceFieldCard(G, 'old', G.pendingPlayCard.resolutionDecision);

      expect(G.playerField.energyLine).not.toContain(oldCard);
      expect(G.playerField.removal).toContain(oldCard);
      expect(playCardLogic).not.toHaveBeenCalled();
    });

    it('passes persisted provenance through a replacement placement', () => {
      const G = createTestGameState({
        activeResolution: { playerId: '0', sourceCardId: 'replacement-source' },
      });
      const source = createTestCard({ gameCardId: 'replacement-source' });
      const oldCard = createTestCard({ gameCardId: 'old' });
      const newCard = createTestCard({ gameCardId: 'new' });
      G.playerField.frontLine = [source, oldCard];
      G.playerField.sidelined = [newCard];
      const zoneChangeCause = {
        category: 'ability' as const,
        sourceCardId: source.gameCardId,
        sourcePlayerId: '0',
        sourceAbilityId: 'replacement-source-main',
      };
      G.pendingPlayCard = {
        cardId: newCard.gameCardId,
        playerId: '0',
        resting: false,
        targetZone: 'frontLine',
        fromZone: 'sidelined',
        zoneChangeCause,
        resolutionDecision: { decisionId: 'replacement-placement', revision: 0 },
      };

      replaceFieldCard(G, oldCard.gameCardId, G.pendingPlayCard.resolutionDecision);

      expect(playCardLogic).toHaveBeenCalledWith(
        G,
        '0',
        newCard.gameCardId,
        'frontLine',
        'sidelined',
        {
          restForDuration: 0,
          triggerOnPlayed: true,
          destinationZone: undefined,
          zoneChangeCause,
        },
      );
    });

    it('keeps explicit triggerOnPlayed true when replacing from a field zone', () => {
      const G = createTestGameState();
      const oldCard = createTestCard({ gameCardId: 'old' });
      const movingCard = createTestCard({ gameCardId: 'moving' });
      G.playerField.energyLine = [oldCard];
      G.playerField.frontLine = [movingCard];

      G.pendingPlayCard = {
        cardId: 'moving',
        playerId: '0',
        resting: false,
        targetZone: 'energyLine',
        fromZone: 'frontLine',
        triggerOnPlayed: true,
        resolutionDecision: { decisionId: 'replace-trigger', revision: 0 },
      };

      replaceFieldCard(G, 'old', G.pendingPlayCard.resolutionDecision);

      expect(playCardLogic).toHaveBeenCalledWith(G, '0', 'moving', 'energyLine', 'frontLine', {
        restForDuration: 0,
        triggerOnPlayed: true,
      });
    });

    it('clears the pending replacement when a flagged selected-card cost cannot be settled', () => {
      vi.mocked(settlePendingPlayCardCost).mockReturnValue(false);

      const G = createTestGameState();
      const oldCard = createTestCard({ gameCardId: 'old' });
      const newCard = createTestCard({ gameCardId: 'new' });
      G.playerField.frontLine = [oldCard];
      G.playerField.hand = [newCard];
      G.pendingPlayCard = {
        cardId: 'new',
        playerId: '0',
        resting: false,
        targetZone: 'frontLine',
        fromZone: 'hand',
        paySelectedCardCost: true,
        resolutionDecision: { decisionId: 'replace-cost', revision: 0 },
      };

      const result = replaceFieldCard(G, 'old', G.pendingPlayCard.resolutionDecision);

      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
      expect(G.pendingPlayCard).toBeUndefined();
      expect(playCardLogic).not.toHaveBeenCalled();
    });
  });

  describe('cancelPendingPlayCard', () => {
    it('should return INVALID_MOVE if no pendingPlayCard exists', () => {
      const G = createTestGameState();
      const result = cancelPendingPlayCard(G, '0');

      expect(result).toBe('INVALID_MOVE');
    });

    it('should clear pendingPlayCard and continue with the pending player', () => {
      const G = createTestGameState();
      G.pendingPlayCard = {
        cardId: 'new',
        playerId: '1',
        resting: false,
      };

      const result = cancelPendingPlayCard(G, '0');

      expect(G.pendingPlayCard).toBeUndefined();
      expect(result).toEqual({ status: 'COMPLETE', playerId: '0' });
    });

    it('records a cancelled placement as zero without clearing lastMovedCard', () => {
      const G = createTestGameState({
        activeResolution: {
          playerId: '0',
          lastActionResultCount: 1,
          lastMovedCardId: 'earlier-move',
        },
      });
      G.pendingPlayCard = { cardId: 'new', playerId: '0', resting: false };

      cancelPendingPlayCard(G, '0');

      expect(G.activeResolution?.lastActionResultCount).toBe(0);
      expect(G.activeResolution?.lastMovedCardId).toBe('earlier-move');
    });
  });
});
