import { describe, it, expect, vi } from 'vitest';
import { RevealAction } from '@core-types';
import { createTestCard, createTestGameState } from '../test/factories';
import { revealHandler } from './reveal';
import { ExecuteActionsFn, ResolverContext } from '../effectResolver/types';

describe('reveal action', () => {
  const context: ResolverContext = {
    executeActions: vi.fn() as unknown as ExecuteActionsFn,
    triggerContext: {
      playerId: '0',
      sourceCardId: 'source-card',
    },
  };

  it('should reveal a card from deck and move it to hand', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target-card', name: 'Test Card' });
    G.playerField.deck = [card];
    G.playerField.hand = [];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-card',
      lastMovedCardCurrentBp: 5000,
    };

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'deck',
      destinationZone: 'hand',
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.deck).toHaveLength(0);
    expect(G.playerField.hand).toHaveLength(1);
    expect(G.playerField.hand[0].gameCardId).toBe('target-card');

    expect(G.turnHistory.events.filter((event) => event.type === 'movedToZone')).toEqual([
      expect.objectContaining({
        cardId: 'target-card',
        from: 'deck',
        to: 'hand',
        zoneChangeCause: expect.objectContaining({
          category: 'ability',
          sourceCardId: 'source-card',
        }),
      }),
    ]);

    // Check tracking
    expect(G.activeResolution?.lastMovedCardId).toBe('target-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('deck');
    expect(G.activeResolution?.lastMovedCardCurrentBp).toBeUndefined();

    // Check public reveal record
    expect(G.publicReveals).toHaveLength(1);
    const [publicReveal] = G.publicReveals;
    expect(publicReveal).toMatchObject({ cardId: 'target-card', batchId: expect.any(Number) });
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toEqual([
      expect.objectContaining({ cardId: publicReveal.cardId, batchId: publicReveal.batchId }),
    ]);
  });

  it('should reveal the top deck card and keep it face up when returning it to the top of the deck', () => {
    const G = createTestGameState();
    G.playerField.deck = [
      createTestCard({ gameCardId: 'bottom-card', visibility: 'hidden' }),
      createTestCard({ gameCardId: 'target-card', visibility: 'hidden' }),
    ];
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source-card',
      lastMovedCardId: 'drawn-card',
      lastMovedCardSourceZone: 'deck',
      lastMovedCardSourceVisibility: 'hidden',
    };

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'deck',
      destinationZone: 'deck',
      faceUpOnTop: true,
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual([
      'bottom-card',
      'target-card',
    ]);
    expect(G.playerField.deck[0].visibility).toBe('hidden');
    expect(G.playerField.deck[1].visibility).toBe('public');
    expect(G.activeResolution?.lastMovedCardId).toBe('drawn-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('deck');
    expect(G.activeResolution?.lastMovedCardSourceVisibility).toBe('hidden');
  });

  it('should reveal a card from hand and keep it there', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target-card' });
    G.playerField.hand = [card];

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'hand',
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.hand).toHaveLength(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('target-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('hand');
    expect(G.publicReveals).toHaveLength(1);
  });

  it('should reveal all cards from the opponents hand and keep them there', () => {
    const G = createTestGameState();
    const oppCardA = createTestCard({ gameCardId: 'opp-hand-1', name: 'Opponent Hand 1' });
    const oppCardB = createTestCard({ gameCardId: 'opp-hand-2', name: 'Opponent Hand 2' });
    const ownHandBefore = G.playerField.hand.map((card) => card.gameCardId);
    G.playerTwoField.hand = [oppCardA, oppCardB];

    const action: RevealAction = {
      type: 'reveal',
      sourceZone: 'hand',
      dynamicCount: {
        source: 'zoneAggregate',
        zone: 'hand',
        targetField: 'opponent',
        baseValue: 0,
        perCount: 1,
      },
      restrictions: {
        targetField: 'opponent',
      },
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(2);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(ownHandBefore);
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual([
      'opp-hand-1',
      'opp-hand-2',
    ]);
    expect(G.activeResolution?.playerId).toBe('0');
    expect(G.activeResolution?.lastMovedCardId).toBe('opp-hand-1');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('hand');
    expect(G.publicReveals).toHaveLength(2);
    expect(G.publicReveals.every((reveal) => reveal.playerId === '1')).toBe(true);
    expect(G.lastPublicReveal?.cardId).toBe('opp-hand-2');
    expect(G.lastPublicReveal?.playerId).toBe('1');

    const revealEvents = G.turnHistory.events.filter((event) => event.type === 'reveal');
    expect(revealEvents).toHaveLength(2);
    expect(revealEvents.every((event) => event.playerId === '1')).toBe(true);
  });

  it('should reveal all cards from hand when dynamicCount matches hand size', () => {
    const G = createTestGameState();
    const firstCard = createTestCard({ gameCardId: 'hand-1' });
    const secondCard = createTestCard({ gameCardId: 'hand-2' });
    G.playerField.hand = [firstCard, secondCard];

    const action: RevealAction = {
      type: 'reveal',
      sourceZone: 'hand',
      dynamicCount: {
        source: 'zoneAggregate',
        zone: 'hand',
        targetField: 'self',
        baseValue: 0,
        perCount: 1,
      },
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(2);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual(['hand-1', 'hand-2']);
    expect(G.publicReveals).toHaveLength(2);
    expect(G.publicReveals.every((reveal) => reveal.playerId === '0')).toBe(true);
  });

  it('should reveal a card from life', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'target-card', visibility: 'hidden' });
    G.playerField.life = [card];

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'life',
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.life).toHaveLength(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('target-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('life');
  });

  it('should reveal a chosen opponent life card in place without disturbing life order', () => {
    const G = createTestGameState();
    G.playerField.life = [createTestCard({ gameCardId: 'self-life', visibility: 'hidden' })];
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'opp-life-1', visibility: 'hidden' }),
      createTestCard({ gameCardId: 'opp-life-2', visibility: 'hidden' }),
      createTestCard({ gameCardId: 'opp-life-3', visibility: 'hidden' }),
    ];

    const action: RevealAction = {
      type: 'reveal',
      target: 'opponentDecision',
      chosenTargets: ['opp-life-2'],
      count: 1,
      sourceZone: 'life',
      restrictions: {
        zones: ['life'],
        targetField: 'opponent',
      },
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['self-life']);
    expect(G.playerTwoField.life.map((card) => card.gameCardId)).toEqual([
      'opp-life-1',
      'opp-life-2',
      'opp-life-3',
    ]);
    expect(G.playerTwoField.life[0].visibility).toBe('hidden');
    expect(G.playerTwoField.life[1].visibility).toBe('public');
    expect(G.playerTwoField.life[2].visibility).toBe('hidden');
    expect(G.activeResolution?.playerId).toBe('0');
    expect(G.activeResolution?.lastMovedCardId).toBe('opp-life-2');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('life');
    expect(G.publicReveals).toHaveLength(1);
    expect(G.publicReveals[0].cardId).toBe('opp-life-2');
    expect(G.publicReveals[0].playerId).toBe('1');

    const revealEvents = G.turnHistory.events.filter((event) => event.type === 'reveal');
    expect(revealEvents).toEqual([
      expect.objectContaining({
        type: 'reveal',
        cardId: 'opp-life-2',
        playerId: '1',
      }),
    ]);
  });

  it('should not record a new reveal when the chosen life card is already face up', () => {
    const G = createTestGameState();
    G.playerTwoField.life = [
      createTestCard({ gameCardId: 'opp-life-1', visibility: 'public' }),
      createTestCard({ gameCardId: 'opp-life-2', visibility: 'hidden' }),
    ];

    const action: RevealAction = {
      type: 'reveal',
      target: 'opponentDecision',
      chosenTargets: ['opp-life-1'],
      count: 1,
      sourceZone: 'life',
      restrictions: {
        zones: ['life'],
        targetField: 'opponent',
      },
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(0);
    expect(G.playerTwoField.life.map((card) => card.gameCardId)).toEqual([
      'opp-life-1',
      'opp-life-2',
    ]);
    expect(G.publicReveals).toHaveLength(0);
    expect(G.turnHistory.events.filter((event) => event.type === 'reveal')).toHaveLength(0);
    expect(G.activeResolution?.lastMovedCardId).toBeUndefined();
  });

  it('should reveal a card from under', () => {
    const G = createTestGameState();
    const cardUnder = createTestCard({ gameCardId: 'under-card' });
    const sourceCard = createTestCard({
      gameCardId: 'source-card',
      cardsUnder: [{ ...cardUnder, visibility: 'hidden' }],
    });
    G.playerField.frontLine = [sourceCard];

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'under',
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('under-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('under');
  });

  it('should handle zero cards available to reveal', () => {
    const G = createTestGameState();
    G.playerField.deck = [];

    const action: RevealAction = {
      type: 'reveal',
      count: 1,
      sourceZone: 'deck',
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(0);
    expect(G.activeResolution?.lastMovedCardId).toBeUndefined();
  });

  it('reveals the source card itself from hand when target is self and other cards follow it', () => {
    const G = createTestGameState();
    G.playerField.hand = [
      createTestCard({ gameCardId: 'fixtureDL', name: 'SampleDY SampleDZ', power: 3000 }),
      createTestCard({ gameCardId: 'trailing-event', type: 'event', power: 0 }),
    ];

    const action: RevealAction = {
      type: 'reveal',
      target: 'self',
      sourceZone: 'hand',
      isPublic: true,
    };

    const result = revealHandler(G, action, 'fixtureDL', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([
      'fixtureDL',
      'trailing-event',
    ]);
    expect(G.activeResolution?.lastMovedCardId).toBe('fixtureDL');
    expect(G.publicReveals.map((reveal) => reveal.cardId)).toEqual(['fixtureDL']);
  });

  it('reveals the last chosen card from hand when target is lastChosen', () => {
    const G = createTestGameState({
      activeResolution: {
        playerId: '0',
        sourceCardId: 'source-card',
        targetHistory: [['chosen-hand-card']],
      },
    });
    G.playerField.hand = [
      createTestCard({ gameCardId: 'chosen-hand-card', name: 'Chosen Card' }),
      createTestCard({ gameCardId: 'trailing-hand-card', name: 'Trailing Card' }),
    ];

    const action: RevealAction = {
      type: 'reveal',
      target: 'lastChosen',
      sourceZone: 'hand',
      isPublic: true,
    };

    const result = revealHandler(G, action, 'source-card', '0', 0, context);

    expect(result).toBe(1);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([
      'chosen-hand-card',
      'trailing-hand-card',
    ]);
    expect(G.activeResolution?.lastMovedCardId).toBe('chosen-hand-card');
    expect(G.publicReveals.map((reveal) => reveal.cardId)).toEqual(['chosen-hand-card']);
  });
});
