import { describe, it, expect } from 'vitest';
import { executeActions, updateMovementTracking } from './execute';
import { createTestCard, createTestGameState } from '../test/factories';
import { EffectAction } from '@core-types';

describe('executeActions', () => {
  it('should track lastMovedCardId after a move action', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1' });
    G.playerField.hand = [card];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
    };

    const actions: EffectAction[] = [
      {
        type: 'moveToZone',
        target: 'all',
        destinationZone: 'energyLine',
        restrictions: { zones: ['hand'] },
      },
    ];

    executeActions(G, actions, 'source-id', '0');

    expect(G.activeResolution.lastMovedCardId).toBe('card-1');
    expect(G.activeResolution.lastMovedCardSourceZone).toBe('hand');
  });

  it('should track lastMovedCardId after a sideline action', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1' });
    G.playerField.frontLine = [card];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
    };

    const actions: EffectAction[] = [{ type: 'sideline', target: 'frontLine' }];

    executeActions(G, actions, 'source-id', '0');

    expect(G.activeResolution.lastMovedCardId).toBe('card-1');
    expect(G.activeResolution.lastMovedCardSourceZone).toBe('frontLine');
  });

  it('should track lastMovedCardId after a placeFromDeck action', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'card-1', name: 'SampleFG' });
    G.playerField.deck = [card];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
    };

    const actions: EffectAction[] = [{ type: 'placeFromDeck', count: 1, destinationZone: 'hand' }];

    executeActions(G, actions, 'source-id', '0');

    expect(G.activeResolution.lastMovedCardId).toBe('card-1');
    expect(G.activeResolution.lastMovedCardSourceZone).toBe('deck');
  });

  it('tracks a field-line pre-move BP snapshot and clears it for the later non-field move', () => {
    const G = createTestGameState();
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-id',
      lastMovedCardId: 'old-card',
      lastMovedCardCurrentBp: 6000,
    };
    G.turnHistory.events.push(
      {
        type: 'movedToZone',
        cardId: 'sacrificed-card',
        from: 'frontLine',
        to: 'sidelined',
        playerId: '0',
        phase: 'main',
        currentBpBeforeMove: 5000,
      },
      {
        type: 'movedToZone',
        cardId: 'drawn-card',
        from: 'deck',
        to: 'hand',
        playerId: '0',
        phase: 'main',
      },
    );

    updateMovementTracking(G, 0, G.turnHistory.events.length);

    expect(G.activeResolution.lastMovedCardId).toBe('drawn-card');
    expect(G.activeResolution.lastMovedCardCurrentBp).toBeUndefined();
  });

  it('tracks the field-line current-BP snapshot when it is the latest movement', () => {
    const G = createTestGameState();
    G.activeResolution = { playerId: '0', sourceCardId: 'source-id' };
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: 'sacrificed-card',
      from: 'energyLine',
      to: 'sidelined',
      playerId: '0',
      phase: 'main',
      currentBpBeforeMove: 5000,
    });

    updateMovementTracking(G, 0, G.turnHistory.events.length);

    expect(G.activeResolution.lastMovedCardId).toBe('sacrificed-card');
    expect(G.activeResolution.lastMovedCardCurrentBp).toBe(5000);
  });
});
