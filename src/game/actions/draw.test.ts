import { describe, expect, it } from 'vitest';
import { DrawAction } from '@core-types';
import { drawHandler } from './draw';
import { createTestCard, createTestGameState } from '../test/factories';

describe('draw action', () => {
  it.each(['public', 'private'] as const)(
    'attributes draws only to public sources (%s)',
    (visibility) => {
      const G = createTestGameState();
      const action: DrawAction = { type: 'draw', targetPlayer: 'opponent', count: 1 };
      const ability = {
        id: 'source-onPlayed-draw',
        timing: 'onPlayed',
        description: 'Your opponent draws a card.',
        actions: [action],
      } as const;
      const source = createTestCard({
        gameCardId: 'source',
        name: 'Public source',
        visibility,
        abilities: [{ ...ability, actions: [action] }],
      });
      (visibility === 'public' ? G.playerField.frontLine : G.playerField.hand).push(source);
      G.playerTwoField.deck = [createTestCard({ gameCardId: 'hidden-draw' })];

      expect(drawHandler(G, action, 'source', '0', 0)).toBe(1);
      expect(G.turnHistory.events).toEqual([
        {
          type: 'cardsDrawn',
          playerId: '1',
          count: 1,
          reason: 'ability',
          drawnCards: [{ name: 'Test Card', baseRequiredEnergy: 0 }],
          ...(visibility === 'public'
            ? {
                source: {
                  cardName: 'Public source',
                  timing: 'onPlayed',
                  description: ability.description,
                },
              }
            : {}),
        },
      ]);
    },
  );

  it('finishes an effect draw from an empty deck without ending the game', () => {
    const G = createTestGameState();
    G.playerField.deck = [];

    expect(drawHandler(G, { type: 'draw', count: 1 }, 'source-card', '0', 0)).toBe(0);
    expect(G.pendingGameEnd).toBeUndefined();
    expect(G.turnHistory.events).toEqual([]);
  });

  it('tracks the actual last drawn card and preserves its source visibility snapshot', () => {
    const G = createTestGameState();
    G.playerField.hand = [
      createTestCard({ gameCardId: 'previously-drawn-card', drawnThisTurn: true }),
    ];
    G.playerField.deck = [
      createTestCard({ gameCardId: 'bottom-card', visibility: 'hidden' }),
      createTestCard({
        gameCardId: 'last-drawn-card',
        name: 'Second draw',
        requiredEnergy: 2,
        visibility: 'public',
      }),
      createTestCard({ gameCardId: 'first-drawn-card', name: 'First draw', visibility: 'hidden' }),
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      lastMovedCardCurrentBp: 5000,
    };

    const action: DrawAction = {
      type: 'draw',
      count: 2,
    };

    const result = drawHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(2);
    expect(G.playerField.hand.map((card) => card.gameCardId)).toEqual([
      'previously-drawn-card',
      'last-drawn-card',
      'first-drawn-card',
    ]);
    expect(G.playerField.hand[1].visibility).toBe('private');
    expect(G.activeResolution?.lastMovedCardId).toBe('last-drawn-card');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('deck');
    expect(G.activeResolution?.lastMovedCardSourceVisibility).toBe('public');
    expect(G.activeResolution?.lastMovedCardCurrentBp).toBeUndefined();
    expect(
      G.playerField.hand.find((card) => card.gameCardId === 'previously-drawn-card')?.drawnThisTurn,
    ).toBe(false);
    expect(
      G.playerField.hand.filter((card) => card.drawnThisTurn).map((card) => card.gameCardId),
    ).toEqual(['last-drawn-card', 'first-drawn-card']);
    expect(G.turnHistory.events).toContainEqual({
      type: 'cardsDrawn',
      playerId: '0',
      count: 2,
      reason: 'ability',
      drawnCards: [
        { name: 'First draw', baseRequiredEnergy: 0 },
        { name: 'Second draw', baseRequiredEnergy: 2 },
      ],
    });
  });

  it('clears existing hand markers before a draw action', () => {
    const G = createTestGameState();
    const existingCard = createTestCard({ gameCardId: 'existing-card', drawnThisTurn: true });
    G.playerField.hand = [existingCard];
    G.playerField.deck = [createTestCard({ gameCardId: 'new-card' })];

    expect(drawHandler(G, { type: 'draw', count: 1 }, 'source-card', '0', 0)).toBe(1);

    expect(existingCard.drawnThisTurn).toBe(false);
    expect(G.playerField.hand.find((card) => card.gameCardId === 'new-card')?.drawnThisTurn).toBe(
      true,
    );
  });

  it('marks only cards actually drawn into life', () => {
    const G = createTestGameState();
    const existingLifeCard = createTestCard({ gameCardId: 'existing-life-card' });
    G.playerField.life = [existingLifeCard];
    G.playerField.deck = [createTestCard({ gameCardId: 'drawn-life-card' })];

    const result = drawHandler(
      G,
      { type: 'draw', destinationZone: 'life', count: 1 },
      'source-card',
      '0',
      0,
    );

    expect(result).toBe(1);
    expect(existingLifeCard.drawnThisTurn).toBeUndefined();
    expect(G.playerField.life.at(-1)?.drawnThisTurn).toBe(true);
    expect(G.turnHistory.events).not.toContainEqual(
      expect.objectContaining({ type: 'cardsDrawn' }),
    );
  });

  it('can draw from the opponent deck into the opponent hand', () => {
    const G = createTestGameState();
    G.playerField.hand = [];
    G.playerField.deck = [createTestCard({ gameCardId: 'self-deck-card' })];
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'opponent-bottom-card' }),
      createTestCard({ gameCardId: 'opponent-top-card' }),
    ];

    const action: DrawAction = {
      type: 'draw',
      targetPlayer: 'opponent',
      count: 1,
    };

    const result = drawHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['self-deck-card']);
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['opponent-top-card']);
    expect(G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual(['opponent-bottom-card']);
  });

  it('can draw for the owner of the last chosen target', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [createTestCard({ gameCardId: 'own-target' })];
    G.playerField.hand = [];
    G.playerField.deck = [createTestCard({ gameCardId: 'own-deck-card' })];
    G.playerTwoField.frontLine = [createTestCard({ gameCardId: 'opponent-target' })];
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'opponent-bottom-card' }),
      createTestCard({ gameCardId: 'opponent-top-card' }),
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      selectedTargets: ['opponent-target'],
    };

    const action: DrawAction = {
      type: 'draw',
      targetPlayer: 'lastChosenOwner',
      count: 1,
    };

    const result = drawHandler(G, action, 'source-card', '0', 0);

    expect(result).toBe(1);
    expect(G.playerField.hand).toHaveLength(0);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['own-deck-card']);
    expect(G.playerTwoField.hand.map((card) => card.gameCardId)).toEqual(['opponent-top-card']);
    expect(G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual(['opponent-bottom-card']);
  });

  it('opens a draw choice for the resolved draw target', () => {
    const G = createTestGameState();
    G.playerTwoField.hand = [];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'opponent-bottom-card' }),
      createTestCard({ gameCardId: 'opponent-top-card' }),
    ];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        actions: [],
      },
    };

    const action: DrawAction = {
      type: 'draw',
      targetPlayer: 'opponent',
      count: 2,
      drawChoice: { min: 0, label: 'opponentMayDraw' },
    };

    const result = drawHandler(G, action, 'source-card', '0', 0);

    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'drawChoice', playerId: '1' });
    expect(G.activeResolution.drawChoice).toMatchObject({
      actionIndex: 0,
      resolverPlayerId: '0',
      decisionOwnerId: '1',
      targetPlayerId: '1',
      min: 0,
      max: 2,
      label: 'opponentMayDraw',
    });
    expect(G.playerTwoField.hand).toHaveLength(0);
  });

  it('caps draw choice max by the target deck size', () => {
    const G = createTestGameState();
    G.playerTwoField.deck = [createTestCard({ gameCardId: 'only-opponent-card' })];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        actions: [],
      },
    };

    const result = drawHandler(
      G,
      { type: 'draw', targetPlayer: 'opponent', count: 2, drawChoice: { min: 0 } },
      'source-card',
      '0',
      0,
    );

    expect(result).toEqual({ status: 'WAITING_FOR_INPUT', stage: 'drawChoice', playerId: '1' });
    expect(G.activeResolution.drawChoice?.max).toBe(1);
  });

  it('auto-resolves a zero-card draw choice without changing last moved card', () => {
    const G = createTestGameState();
    G.playerTwoField.deck = [];
    G.activeResolution = {
      phase: 'ITERATING_ACTIONS',
      playerId: '0',
      sourceCardId: 'source-card',
      actionIndex: 0,
      lastMovedCardId: 'previous-card',
      ability: {
        id: 'test-ability',
        timing: 'onPlayed',
        actions: [],
      },
    };

    const result = drawHandler(
      G,
      { type: 'draw', targetPlayer: 'opponent', count: 2, drawChoice: { min: 0 } },
      'source-card',
      '0',
      0,
    );

    expect(result).toBe(0);
    expect(G.activeResolution.drawChoice).toBeUndefined();
    expect(G.activeResolution.lastMovedCardId).toBe('previous-card');
  });
});
