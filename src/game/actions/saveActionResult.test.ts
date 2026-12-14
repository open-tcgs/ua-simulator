import { describe, expect, it } from 'vitest';
import { createTestAbility, createTestCard, createTestGameState } from '../test/factories';
import {
  appendSavedActionResult,
  appendPendingSavedActionResult,
  appendSavedSidelineResult,
  consumeSavedActionResult,
  getCompletedResultCardIds,
  initializeCompletedActionResult,
  getSavedActionResult,
  getSavedActionResultRemainder,
  initializeSavedActionResult,
  queueNextPendingSavedResultPlay,
} from './saveActionResult';

describe('saveActionResult helpers', () => {
  it('rebuilds fixed-line eligibility and payment for the next queued card', () => {
    const G = createTestGameState();
    G.playerField.hand = [
      createTestCard({
        gameCardId: 'second',
        playRestrictions: [
          {
            zone: 'frontLine',
            conditions: [{ type: 'cardExists', targetCardName: 'Missing character' }],
          },
        ],
      }),
      createTestCard({ gameCardId: 'third' }),
    ];
    G.pendingPlayCard = {
      cardId: 'first',
      playerId: '0',
      resting: true,
      autoPlacement: 'frontLine',
      playMode: 'effect',
      paySelectedCardCost: true,
      apCostPaid: 1,
      validDestinations: ['frontLine'],
      remainingCardIds: ['second', 'third'],
    };

    expect(queueNextPendingSavedResultPlay(G, G.pendingPlayCard)).toBe(true);
    expect(G.pendingPlayCard).toMatchObject({ cardId: 'second', validDestinations: [] });
    expect(G.pendingPlayCard?.apCostPaid).toBeUndefined();

    expect(queueNextPendingSavedResultPlay(G, G.pendingPlayCard)).toBe(true);
    expect(G.pendingPlayCard).toMatchObject({
      cardId: 'third',
      validDestinations: ['frontLine'],
    });
  });

  it('initializes a result key to an empty set without removing other saved results', () => {
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
        savedActionResults: {
          existing: ['already-saved'],
          target: ['stale'],
        },
      },
    });

    initializeSavedActionResult(G, 'target');

    expect(G.activeResolution?.savedActionResults).toEqual({
      existing: ['already-saved'],
      target: [],
    });
  });

  it('clears consumed ids when replacing the same result key', () => {
    const G = createTestGameState({
      activeResolution: {
        savedActionResults: { target: ['old'] },
        consumedSavedActionResults: { target: ['old'], other: ['kept'] },
      },
    });

    initializeSavedActionResult(G, 'target');

    expect(G.activeResolution?.savedActionResults?.target).toEqual([]);
    expect(G.activeResolution?.consumedSavedActionResults).toEqual({ other: ['kept'] });
  });

  it('appends moved card ids in order and creates the result set on demand', () => {
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
      },
    });

    appendSavedActionResult(G, 'target', 'first');
    appendSavedActionResult(G, 'target', 'second');

    expect(G.activeResolution?.savedActionResults?.target).toEqual(['first', 'second']);
  });

  it('is a no-op without a result key or active resolution', () => {
    const G = createTestGameState();

    initializeSavedActionResult(G, 'target');
    appendSavedActionResult(G, undefined, 'first');

    expect(G.activeResolution).toBeUndefined();
  });

  it('counts only sideline events emitted during this operation', () => {
    const G = createTestGameState({ activeResolution: { playerId: '0' } });
    initializeCompletedActionResult(G, 'target', 'sideline');
    const event = { type: 'sidelined', cardId: 'first', playerId: '0', from: 'hand' } as const;
    G.turnHistory.events.push(event);
    const eventStart = G.turnHistory.events.length;

    appendSavedSidelineResult(G, 'target', 'first', eventStart);
    expect(getCompletedResultCardIds(G, 'target')).toEqual([]);

    G.turnHistory.events.push(event);
    appendSavedSidelineResult(G, 'target', 'first', eventStart);
    expect(getCompletedResultCardIds(G, 'target')).toEqual(['first']);
  });

  it('tracks consumed ids separately from the original saved result', () => {
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'source',
        playerId: '0',
        ability: createTestAbility({ actions: [] }),
        savedActionResults: {
          target: ['first', 'second', 'third'],
        },
      },
    });

    consumeSavedActionResult(G, 'target', 'second');
    consumeSavedActionResult(G, 'target', 'missing');

    expect(getSavedActionResult(G, 'target')).toEqual(['first', 'second', 'third']);
    expect(getSavedActionResultRemainder(G, 'target')).toEqual(['first', 'third']);
    expect(G.activeResolution?.consumedSavedActionResults?.target).toEqual(['second', 'missing']);
  });

  it('requires the pending producer owner to match correlation, source, and ability', () => {
    const G = createTestGameState({
      activeResolution: {
        correlationId: 'resolution-2',
        sourceCardId: 'source-2',
        ability: createTestAbility({ id: 'ability-2', actions: [] }),
        savedActionResults: { played: [] },
      },
    });
    const pending = {
      cardId: 'played-card',
      playerId: '0',
      resting: true,
      saveResultAs: 'played',
      savedResultOwner: {
        correlationId: 'resolution-1',
        sourceCardId: 'source-2',
        abilityId: 'ability-2',
      },
    };

    appendPendingSavedActionResult(G, pending, pending.cardId, 0);
    expect(G.activeResolution?.savedActionResults?.played).toEqual([]);

    pending.savedResultOwner.correlationId = 'resolution-2';
    appendPendingSavedActionResult(G, pending, pending.cardId, 0);
    expect(G.activeResolution?.savedActionResults?.played).toEqual([pending.cardId]);
  });

  it('fails closed when a deferred producer has no correlation identity', () => {
    const G = createTestGameState({
      activeResolution: {
        sourceCardId: 'same-source',
        ability: createTestAbility({ id: 'same-ability', actions: [] }),
        savedActionResults: { played: [] },
      },
    });
    const pending = {
      cardId: 'later-card',
      playerId: '0',
      resting: true,
      saveResultAs: 'played',
      savedResultOwner: { sourceCardId: 'same-source', abilityId: 'same-ability' },
    };

    appendPendingSavedActionResult(G, pending, pending.cardId, 0);

    expect(G.activeResolution?.savedActionResults?.played).toEqual([]);
  });

  it('does not attribute a deferred result to a later resolution with the same source and ability', () => {
    const G = createTestGameState({
      activeResolution: {
        correlationId: 'later-resolution',
        sourceCardId: 'same-source',
        ability: createTestAbility({ id: 'same-ability', actions: [] }),
        savedActionResults: { played: [] },
      },
    });
    const pending = {
      cardId: 'later-card',
      playerId: '0',
      resting: true,
      saveResultAs: 'played',
      savedResultOwner: {
        correlationId: 'original-resolution',
        sourceCardId: 'same-source',
        abilityId: 'same-ability',
      },
    };

    appendPendingSavedActionResult(G, pending, pending.cardId, 0);

    expect(G.activeResolution?.savedActionResults?.played).toEqual([]);
  });
});
