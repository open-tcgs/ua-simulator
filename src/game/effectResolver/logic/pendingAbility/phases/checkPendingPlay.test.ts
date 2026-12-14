import { describe, it, expect } from 'vitest';
import { handleCheckPendingPlay } from './checkPendingPlay';
import { createTestCard, createTestGameState } from '../../../../test/factories';
import { createResolutionDecision } from '../../resolutionDecision';
import { resolvePendingAbilityQueue } from '../resolvePendingAbilityQueue';
import { orchestration as triggerOrdering } from '../../../../moves/triggerOrdering';

describe('handleCheckPendingPlay', () => {
  it('should return void if no pendingPlayCard', () => {
    const G = createTestGameState();
    G.pendingPlayCard = undefined;

    const result = handleCheckPendingPlay(G, '0');
    expect(result).toBeUndefined();
  });

  it('should return WAITING_FOR_INPUT resolveAbilities if pendingPlayCard exists without targetZone', () => {
    const G = createTestGameState();
    G.pendingPlayCard = {
      cardId: 'c1',
      resting: false,
      playerId: '0',
    };

    const result = handleCheckPendingPlay(G, '0');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '0',
    });
  });

  it('should return WAITING_FOR_INPUT pickFieldReplacement if pendingPlayCard has targetZone', () => {
    const G = createTestGameState();
    G.pendingPlayCard = {
      cardId: 'c1',
      resting: false,
      playerId: '0',
      targetZone: 'frontLine',
    };

    const result = handleCheckPendingPlay(G, '0');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickFieldReplacement',
      playerId: '0',
    });
  });

  it('should return the pending card owner instead of the resolver player', () => {
    const G = createTestGameState();
    G.pendingPlayCard = {
      cardId: 'c1',
      resting: false,
      playerId: '1',
    };

    const result = handleCheckPendingPlay(G, '0');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'resolveAbilities',
      playerId: '1',
    });
  });

  it('auto-resolves an event pending play instead of waiting for resolveAbilities', () => {
    const eventCard = createTestCard({
      gameCardId: 'event-1',
      type: 'event',
      abilities: [],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [eventCard],
      },
      pendingPlayCard: {
        cardId: 'event-1',
        resting: false,
        playerId: '1',
        fromZone: 'sidelined',
      },
    });

    const result = handleCheckPendingPlay(G, '0');

    expect(result).toBeUndefined();
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.playerField.sidelined.some((card) => card.gameCardId === 'event-1')).toBe(true);
  });

  it('saves a successfully auto-resolved event play before clearing pending state', () => {
    const eventCard = createTestCard({
      gameCardId: 'saved-event-1',
      type: 'event',
      abilities: [],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        sidelined: [eventCard],
      },
      activeResolution: {
        correlationId: 'event-resolution',
        sourceCardId: 'event-source',
        savedActionResults: { played: [] },
      },
      pendingPlayCard: {
        cardId: eventCard.gameCardId,
        resting: true,
        playerId: '0',
        fromZone: 'sidelined',
        saveResultAs: 'played',
        savedResultOwner: {
          correlationId: 'event-resolution',
          sourceCardId: 'event-source',
        },
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.activeResolution?.savedActionResults?.played).toEqual([eventCard.gameCardId]);
    expect(G.pendingPlayCard).toBeUndefined();
  });

  it('records a successful event without on-play triggers and sets result count', () => {
    const eventCard = createTestCard({
      gameCardId: 'no-trigger-event',
      type: 'event',
      abilities: [],
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, sidelined: [eventCard] },
      activeResolution: {
        correlationId: 'event-resolution',
        sourceCardId: 'source',
        savedActionResults: { played: [] },
      },
      pendingPlayCard: {
        cardId: eventCard.gameCardId,
        resting: false,
        playerId: '0',
        fromZone: 'sidelined',
        triggerOnPlayed: false,
        saveResultAs: 'played',
        savedResultOwner: { correlationId: 'event-resolution', sourceCardId: 'source' },
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.activeResolution?.lastActionResultCount).toBe(1);
    expect(G.activeResolution?.savedActionResults?.played).toEqual([eventCard.gameCardId]);
  });

  it('does not save or consume a failed event play with stale source metadata', () => {
    const eventCard = createTestCard({ gameCardId: 'failed-event', type: 'event', abilities: [] });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, sidelined: [eventCard] },
      activeResolution: {
        savedActionResults: { played: ['old'] },
        consumedSavedActionResults: { played: ['old'] },
      },
      pendingPlayCard: {
        cardId: eventCard.gameCardId,
        resting: false,
        playerId: '1',
        fromZone: 'hand',
        savedResultKey: 'played',
        saveResultAs: 'played',
        savedResultOwner: { sourceCardId: 'stale-source' },
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
    expect(G.activeResolution?.savedActionResults?.played).toEqual(['old']);
    expect(G.activeResolution?.consumedSavedActionResults?.played).toEqual(['old']);
  });

  it('auto-resolves a pending unit play when autoPlacement is provided', () => {
    const sourceCard = createTestCard({ gameCardId: 'auto-source' });
    const unitCard = createTestCard({
      gameCardId: 'unit-1',
      type: 'character',
      abilities: [],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [unitCard],
        frontLine: [sourceCard],
      },
      activeResolution: { playerId: '0', sourceCardId: sourceCard.gameCardId },
      pendingPlayCard: {
        cardId: 'unit-1',
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        autoPlacement: 'frontLine',
        zoneChangeCause: {
          category: 'ability',
          sourceCardId: sourceCard.gameCardId,
          sourcePlayerId: '0',
          sourceAbilityId: 'auto-source-main',
        },
      },
    });

    const result = handleCheckPendingPlay(G, '0');

    expect(result).toBeUndefined();
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.playerField.frontLine.some((card) => card.gameCardId === 'unit-1')).toBe(true);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: unitCard.gameCardId,
        from: 'hand',
        to: 'frontLine',
        zoneChangeCause: expect.objectContaining({ sourceCardId: sourceCard.gameCardId }),
      }),
    );
    expect(G.activeResolution?.lastMovedCardId).toBe(unitCard.gameCardId);
  });

  it('rejects a deferred Energy Line placement before spending cost or completing the play', () => {
    const unitCard = createTestCard({
      gameCardId: 'energy-prohibited-unit',
      type: 'character',
      apCost: 1,
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        hand: [unitCard],
        energyLine: [],
        apAvailable: 2,
      },
      pendingPlayCard: {
        cardId: 'energy-prohibited-unit',
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        autoPlacement: 'energyLine',
        paySelectedCardCost: true,
      },
    });

    const result = handleCheckPendingPlay(G, '0');

    expect(result).toEqual({ status: 'INVALID', playerId: '0' });
    expect(G.playerField.apAvailable).toBe(2);
    expect(G.playerField.hand).toEqual([unitCard]);
    expect(G.playerField.energyLine).toEqual([]);
    expect(G.pendingPlayCard).toEqual(
      expect.objectContaining({ cardId: 'energy-prohibited-unit', autoPlacement: 'energyLine' }),
    );
  });

  it('uses the pending owner for an opponent-decision automatic placement preflight', () => {
    const unitCard = createTestCard({
      gameCardId: 'opponent-energy-prohibited-unit',
      type: 'character',
      prohibitedFieldEntryZones: ['energyLine'],
    });
    const G = createTestGameState({
      playerTwoField: {
        ...createTestGameState().playerTwoField,
        hand: [unitCard],
        energyLine: [],
      },
      pendingPlayCard: {
        cardId: 'opponent-energy-prohibited-unit',
        resting: false,
        playerId: '1',
        fromZone: 'hand',
        autoPlacement: 'energyLine',
      },
    });

    const result = handleCheckPendingPlay(G, '0');

    expect(result).toEqual({ status: 'INVALID', playerId: '1' });
    expect(G.playerTwoField.hand).toEqual([unitCard]);
    expect(G.playerTwoField.energyLine).toEqual([]);
    expect(G.pendingPlayCard).toEqual(
      expect.objectContaining({ cardId: 'opponent-energy-prohibited-unit', playerId: '1' }),
    );
  });

  it('automatically completes a legal captured-base Raid without a target prompt', () => {
    const base = createTestCard({ gameCardId: 'captured-base', name: 'Base' });
    const raider = createTestCard({
      gameCardId: 'captured-raider',
      name: 'Raider',
      raidTargets: ['Base'],
      apCost: 0,
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [base], hand: [raider] },
      activeResolution: { actionIndex: 0, turnPlayerId: '0' },
      pendingPlayCard: {
        cardId: raider.gameCardId,
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        isRaid: true,
        playMode: 'effect',
        effectRaid: { baseCardId: base.gameCardId },
        resolutionDecision: createResolutionDecision(),
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.playerField.frontLine[0]?.gameCardId).toBe(raider.gameCardId);
    expect(G.playerField.frontLine[0]?.isRaided).toBe(true);
    expect(G.playerField.frontLine[0]?.raidedCard).toBe(base.gameCardId);
    expect(G.activeResolution).toBeUndefined();
  });

  it('keeps a generic effect-play Raid interactive when no capture exists', () => {
    const raider = createTestCard({
      gameCardId: 'captured-raider',
      name: 'Raider',
      raidTargets: ['Base'],
      apCost: 0,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [createTestCard({ gameCardId: 'other-base', name: 'Base' })],
        hand: [raider],
      },
      pendingPlayCard: {
        cardId: raider.gameCardId,
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        isRaid: true,
        playMode: 'effect',
      },
    });

    const result = handleCheckPendingPlay(G, '0');
    expect(result).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId: '0',
    });
    expect(G.playerField.hand).toContain(raider);
  });

  it('clears a stale captured-base Raid and continues with a zero result', () => {
    const raider = createTestCard({
      gameCardId: 'stale-raider',
      name: 'Raider',
      raidTargets: ['Base'],
      apCost: 0,
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [createTestCard({ gameCardId: 'other-base', name: 'Base' })],
        hand: [raider],
      },
      activeResolution: { lastActionResultCount: 1 },
      pendingPlayCard: {
        cardId: raider.gameCardId,
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        isRaid: true,
        playMode: 'effect',
        effectRaid: { baseCardId: 'not-in-play' },
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toBeUndefined();
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.activeResolution?.lastActionResultCount).toBe(0);
    expect(G.playerField.hand).toContain(raider);
  });

  it('does not auto-resolve a genuine choice Raid even when one base is legal', () => {
    const base = createTestCard({ gameCardId: 'choice-base', name: 'Base' });
    const raider = createTestCard({
      gameCardId: 'choice-raider',
      name: 'Raider',
      raidTargets: ['Base'],
      apCost: 0,
    });
    const G = createTestGameState({
      playerField: { ...createTestGameState().playerField, frontLine: [base], hand: [raider] },
      pendingPlayCard: {
        cardId: raider.gameCardId,
        resting: false,
        playerId: '0',
        fromZone: 'hand',
        isRaid: true,
        playMode: 'effect',
        effectRaid: { baseTarget: 'choice' },
      },
    });

    expect(handleCheckPendingPlay(G, '0')).toEqual({
      status: 'WAITING_FOR_INPUT',
      stage: 'pickRaidTarget',
      playerId: '0',
    });
    expect(G.pendingPlayCard).toBeDefined();
  });

  it('drains captured Raid on-play and when-raided triggers exactly once through the full queue', () => {
    const base = createTestCard({
      gameCardId: 'queued-base',
      name: 'Base',
      abilities: [
        {
          id: 'queued-base-when-raided',
          timing: 'whenRaidedOn',
          description: 'Draw one when this base is Raided.',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const raider = createTestCard({
      gameCardId: 'queued-raider',
      name: 'Raider',
      raidTargets: ['Base'],
      apCost: 0,
      abilities: [
        {
          id: 'queued-raider-on-played',
          timing: 'onPlayed',
          description: 'Draw one on Play.',
          actions: [{ type: 'draw', count: 1 }],
        },
      ],
    });
    const G = createTestGameState({
      playerField: {
        ...createTestGameState().playerField,
        frontLine: [base],
        hand: [raider],
        deck: [
          createTestCard({ gameCardId: 'queued-draw-1' }),
          createTestCard({ gameCardId: 'queued-draw-2' }),
        ],
      },
      pendingPlayCard: {
        cardId: raider.gameCardId,
        resting: false,
        playerId: '0',
        playMode: 'effect',
        fromZone: 'hand',
        isRaid: true,
        effectRaid: { baseCardId: base.gameCardId },
        resolutionDecision: createResolutionDecision(),
      },
    });

    const result = resolvePendingAbilityQueue(G, '0');

    expect(result).toMatchObject({ status: 'WAITING_FOR_INPUT', stage: 'orderTriggers' });
    expect(G.triggerBuffer).toHaveLength(2);
    expect(triggerOrdering.chooseTriggerOrder(G, '0', { order: [1, 0] })).not.toBe('INVALID_MOVE');
    expect(resolvePendingAbilityQueue(G, '0')).toMatchObject({ status: 'COMPLETE' });
    expect(G.pendingPlayCard).toBeUndefined();
    expect(G.pendingAbilities).toHaveLength(0);
    expect(G.triggerBuffer).toHaveLength(0);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(
      expect.arrayContaining(['queued-draw-1', 'queued-draw-2']),
    );
    expect(
      G.turnHistory.events.filter(
        (event) =>
          event.type === 'playedCard' && event.cardId === raider.gameCardId && event.isRaid,
      ),
    ).toHaveLength(1);
  });
});
