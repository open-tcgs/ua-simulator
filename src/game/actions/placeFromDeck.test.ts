import { describe, it, expect } from 'vitest';
import { createTestGameState, createTestCard } from '../test/factories';
import { placeFromDeckHandler } from './placeFromDeck';
import { getPlayerField } from '../effectResolver/queries';
import { PlaceFromDeckActionSchema } from '../../types/actions/placeFromDeck';
import { PlaceFromDeckAction } from '@core-types';

describe('placeFromDeckHandler', () => {
  it.each([undefined, 'departed'])('keeps the top card when the cause is %s', (causeCardId) => {
    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    G.playerField.frontLine = [source];
    G.playerField.sidelined = [createTestCard({ gameCardId: 'departed' })];
    G.playerField.deck = [createTestCard({ gameCardId: 'top' })];
    G.activeResolution = {
      sourceCardId: 'source',
      targets: ['source'],
      context: { playerId: '0', triggeringCardId: 'source', causeCardId },
    };
    const action = PlaceFromDeckActionSchema.parse({
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'under',
      destinationTarget: 'causalSource',
    });
    expect(placeFromDeckHandler(G, action, 'source', '0', 0)).toBe(0);
    expect(G.playerField.deck[0]?.gameCardId).toBe('top');
    expect(source.cardsUnder ?? []).toEqual([]);
    expect(G.turnHistory.events).toEqual([]);
  });

  it('rejects a causal host outside under placement', () => {
    expect(
      PlaceFromDeckActionSchema.safeParse({
        type: 'placeFromDeck',
        count: 1,
        destinationZone: 'sidelined',
        destinationTarget: 'causalSource',
      }).success,
    ).toBe(false);
  });

  it('should move top 2 cards from deck to under the source card', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const card1 = createTestCard({ gameCardId: 'card-1' });
    const card2 = createTestCard({ gameCardId: 'card-2' });
    const card3 = createTestCard({ gameCardId: 'card-3' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard];
    field.deck = [card3, card2, card1]; // card1 is top

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 2,
      destinationZone: 'under',
    };
    const result = placeFromDeckHandler(G, action, 'source-id', '0', 0);

    expect(result).toBe(2);
    expect(G.activeResolution).toBeUndefined();
    expect(field.deck).toHaveLength(1);
    expect(field.deck[0].gameCardId).toBe('card-3');

    expect(field.frontLine[0].cardsUnder).toHaveLength(2);
    expect(field.frontLine[0].cardsUnder![0].gameCardId).toBe('card-1');
    expect(field.frontLine[0].cardsUnder![1].gameCardId).toBe('card-2');

    expect(field.frontLine[0].cardsUnder![0].visibility).toBe('private');

    // Verify no reveal event
    const revealEvents = G.turnHistory.events.filter((e) => e.type === 'reveal');
    expect(revealEvents).toHaveLength(0);

    // Verify movedToZone events
    const moveEvents = G.turnHistory.events.filter((e) => e.type === 'movedToZone');
    expect(moveEvents).toHaveLength(2);
  });

  it('should handle deck having fewer cards than count', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const card1 = createTestCard({ gameCardId: 'card-1' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard];
    field.deck = [card1];

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 5,
      destinationZone: 'under',
    };
    const result = placeFromDeckHandler(G, action, 'source-id', '0', 0);

    expect(result).toBe(1);
    expect(field.deck).toHaveLength(0);
    expect(field.frontLine[0].cardsUnder).toHaveLength(1);
    expect(field.frontLine[0].cardsUnder![0].gameCardId).toBe('card-1');
  });

  it('should return 0 if deck is empty', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard];
    field.deck = [];

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'under',
    };
    const result = placeFromDeckHandler(G, action, 'source-id', '0', 0);

    expect(result).toBe(0);
    expect(field.frontLine[0].cardsUnder || []).toHaveLength(0);
  });

  it('saves only successfully moved top cards in top-first order', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const belowTop = createTestCard({ gameCardId: 'below-top' });
    const top = createTestCard({ gameCardId: 'top' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard];
    field.deck = [belowTop, top];
    G.activeResolution = { sourceCardId: 'source-id' };

    const result = placeFromDeckHandler(
      G,
      {
        type: 'placeFromDeck',
        count: 1,
        destinationZone: 'sidelined',
        saveResultAs: 'milled',
      },
      'source-id',
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(G.activeResolution.savedActionResults).toEqual({ milled: ['top'] });
    expect(field.deck.map((card) => card.gameCardId)).toEqual(['below-top']);
    expect(field.sidelined.map((card) => card.gameCardId)).toEqual(['top']);
  });

  it('moves and saves cards from the bottom in bottom-first order', () => {
    const G = createTestGameState();
    const field = getPlayerField(G, '0');
    field.deck = ['bottom', 'above-bottom', 'top'].map((gameCardId) =>
      createTestCard({ gameCardId, visibility: 'private' }),
    );
    G.activeResolution = { sourceCardId: 'source-id' };

    const result = placeFromDeckHandler(
      G,
      {
        type: 'placeFromDeck',
        count: 2,
        sourceEdge: 'bottom',
        destinationZone: 'sidelined',
        saveResultAs: 'milled',
      },
      'source-id',
      '0',
      0,
    );

    expect(result).toBe(2);
    expect(G.activeResolution.savedActionResults).toEqual({ milled: ['bottom', 'above-bottom'] });
    expect(field.deck.map((card) => card.gameCardId)).toEqual(['top']);
    expect(field.sidelined.map((card) => card.gameCardId)).toEqual(['bottom', 'above-bottom']);
    expect(G.turnHistory.events.map((event) => event.type)).toEqual([
      'movedToZone',
      'sidelined',
      'movedToZone',
      'sidelined',
    ]);
  });

  it('does not save a card when field-entry validation blocks the move', () => {
    const G = createTestGameState();
    const event = createTestCard({
      gameCardId: 'event',
      type: 'event',
      prohibitedFieldEntryZones: ['frontLine'],
    });
    const field = getPlayerField(G, '0');
    field.deck = [event];
    G.activeResolution = { sourceCardId: 'source-id' };

    const result = placeFromDeckHandler(
      G,
      {
        type: 'placeFromDeck',
        count: 1,
        destinationZone: 'frontLine',
        saveResultAs: 'milled',
      },
      'source-id',
      '0',
      0,
    );

    expect(result).toBe(0);
    expect(G.activeResolution.savedActionResults).toEqual({ milled: [] });
    expect(field.deck.map((card) => card.gameCardId)).toEqual(['event']);
  });

  it('should support destinationZone other than under', () => {
    const G = createTestGameState();
    const card1 = createTestCard({ gameCardId: 'card-1' });

    const field = getPlayerField(G, '0');
    field.deck = [card1];
    field.sidelined = [];

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'sidelined',
    };
    const result = placeFromDeckHandler(G, action, 'none', '0', 0);

    expect(result).toBe(1);
    expect(field.deck).toHaveLength(0);
    expect(field.sidelined).toHaveLength(1);
    expect(field.sidelined[0].gameCardId).toBe('card-1');
  });

  it('always stores cards placed under as private', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const card1 = createTestCard({ gameCardId: 'card-1' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard];
    field.deck = [card1];

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'under',
      visibility: 'public',
    };

    placeFromDeckHandler(G, action, 'source-id', '0', 0);

    expect(field.frontLine[0].cardsUnder![0].visibility).toBe('private');
  });

  it('can place the top deck card under the last chosen target', () => {
    const G = createTestGameState();
    const sourceCard = createTestCard({ gameCardId: 'source-id' });
    const chosenTarget = createTestCard({ gameCardId: 'chosen-target' });
    const card1 = createTestCard({ gameCardId: 'card-1' });

    const field = getPlayerField(G, '0');
    field.frontLine = [sourceCard, chosenTarget];
    field.deck = [card1];
    G.activeResolution = {
      sourceCardId: 'source-id',
      targets: ['chosen-target'],
    };

    const action: PlaceFromDeckAction = {
      type: 'placeFromDeck',
      count: 1,
      destinationZone: 'under',
      destinationTarget: 'lastChosen',
      visibility: 'hidden',
    };

    const result = placeFromDeckHandler(G, action, 'source-id', '0', 0, {
      sourceAbilityId: 'attachment-ability',
    });

    expect(result).toBe(1);
    expect(G.turnHistory.events).toContainEqual(
      expect.objectContaining({
        type: 'movedToZone',
        cardId: 'card-1',
        from: 'deck',
        to: 'under',
        zoneChangeCause: expect.objectContaining({
          category: 'ability',
          sourceCardId: 'source-id',
          sourceAbilityId: 'attachment-ability',
        }),
      }),
    );
    expect(field.frontLine[0].cardsUnder ?? []).toHaveLength(0);
    expect(field.frontLine[1].cardsUnder).toHaveLength(1);
    expect(field.frontLine[1].cardsUnder![0].gameCardId).toBe('card-1');
    expect(field.frontLine[1].cardsUnder![0].visibility).toBe('private');
  });
});
