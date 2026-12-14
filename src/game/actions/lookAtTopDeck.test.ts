import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { lookAtTopDeckHandler } from './lookAtTopDeck';
import type { EffectAction } from '@core-types';

describe('lookAtTopDeck action', () => {
  it('opens a private deck window and removes the cards from the deck', () => {
    const G = createTestGameState();
    G.playerField.deck = [
      createTestCard({ gameCardId: 'bottom' }),
      createTestCard({ gameCardId: 'mid' }),
      createTestCard({ gameCardId: 'top' }),
    ];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'look-1',
      count: 2,
      visibility: 'look',
    };

    const result = lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(result).toBe(0);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['bottom']);
    expect(G.activeResolution?.activeDeckWindowId).toBe('look-1');
    expect(G.activeResolution?.deckWindows?.['look-1']).toMatchObject({
      lookId: 'look-1',
      visibility: 'look',
      sourceZone: 'deck',
      exposedCardIds: ['top', 'mid'],
      selectedCards: [],
      selectedCardIds: [],
      selectedCount: 0,
      remainingCardIds: ['top', 'mid'],
      orderedBucketResults: [],
    });
    expect(
      G.activeResolution?.deckWindows?.['look-1'].cards.map((card) => card.gameCardId),
    ).toEqual(['top', 'mid']);
    expect(G.activeResolution?.deckWindows?.['look-1'].revealResult).toBeUndefined();
  });

  it('opens a public reveal window and records reveal metadata', () => {
    const G = createTestGameState();
    G.playerField.deck = [
      createTestCard({ gameCardId: 'deck-1' }),
      createTestCard({ gameCardId: 'deck-2' }),
    ];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'reveal-1',
      count: 1,
      visibility: 'reveal',
    };

    lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['deck-1']);
    expect(G.activeResolution?.deckWindows?.['reveal-1']).toMatchObject({
      exposedCardIds: ['deck-2'],
      remainingCardIds: ['deck-2'],
      revealResult: {
        cardIds: ['deck-2'],
        topCardId: 'deck-2',
      },
    });
  });

  it('opens an opponent-owned public window over only the opponent deck', () => {
    const G = createTestGameState();
    G.playerField.deck = [createTestCard({ gameCardId: 'controller-top' })];
    G.playerTwoField.deck = [
      createTestCard({ gameCardId: 'opponent-bottom' }),
      createTestCard({ gameCardId: 'opponent-top' }),
    ];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'opponent-reveal',
      count: 1,
      visibility: 'reveal',
      deckOwner: 'opponent',
    };

    lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['controller-top']);
    expect(G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual(['opponent-bottom']);
    expect(G.activeResolution?.deckWindows?.['opponent-reveal']).toMatchObject({
      deckOwnerId: '1',
      visibility: 'reveal',
      exposedCardIds: ['opponent-top'],
      revealResult: { cardIds: ['opponent-top'], topCardId: 'opponent-top' },
    });
  });

  it('opens a private life window and removes the cards from life', () => {
    const G = createTestGameState();
    G.playerField.life = [
      createTestCard({ gameCardId: 'life-1' }),
      createTestCard({ gameCardId: 'life-2' }),
      createTestCard({ gameCardId: 'life-3' }),
    ];
    G.playerField.deck = [createTestCard({ gameCardId: 'deck-1' })];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'life-look-1',
      count: 'all',
      visibility: 'look',
      deckOwner: 'self',
      sourceZone: 'life',
    };

    const result = lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(result).toBe(0);
    expect(G.playerField.life).toEqual([]);
    expect(G.playerField.deck.map((card) => card.gameCardId)).toEqual(['deck-1']);
    expect(G.activeResolution?.deckWindows?.['life-look-1']).toMatchObject({
      lookId: 'life-look-1',
      deckOwnerId: '0',
      visibility: 'look',
      sourceZone: 'life',
      selectedCount: 0,
      orderedBucketResults: [],
    });
    expect(
      G.activeResolution?.deckWindows?.['life-look-1'].cards.map((card) => card.gameCardId),
    ).toEqual(['life-3', 'life-2', 'life-1']);
  });

  it('takes only the requested count from life', () => {
    const G = createTestGameState();
    G.playerField.life = [
      createTestCard({ gameCardId: 'life-1' }),
      createTestCard({ gameCardId: 'life-2' }),
      createTestCard({ gameCardId: 'life-3' }),
    ];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'life-look-2',
      count: 2,
      visibility: 'look',
      sourceZone: 'life',
    };

    lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(G.playerField.life.map((card) => card.gameCardId)).toEqual(['life-1']);
    expect(
      G.activeResolution?.deckWindows?.['life-look-2'].cards.map((card) => card.gameCardId),
    ).toEqual(['life-3', 'life-2']);
  });

  it('does nothing when life is empty', () => {
    const G = createTestGameState();
    G.playerField.life = [];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'empty-life-look',
      count: 'all',
      visibility: 'look',
      sourceZone: 'life',
    };

    const result = lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(result).toBe(0);
    expect(G.activeResolution?.deckWindows).toBeUndefined();
  });

  it('does nothing when the deck is empty', () => {
    const G = createTestGameState();
    G.playerField.deck = [];

    const action: EffectAction = {
      type: 'lookAtTopDeck',
      lookId: 'empty-look',
      count: 3,
      visibility: 'look',
    };

    const result = lookAtTopDeckHandler(G, action, 'source-card', '0');

    expect(result).toBe(0);
    expect(G.activeResolution?.deckWindows).toBeUndefined();
  });
});
