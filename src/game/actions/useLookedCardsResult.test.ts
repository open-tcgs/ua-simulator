import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../test/factories';
import { useLookedCardsResultHandler } from './useLookedCardsResult';
import type { EffectAction } from '@core-types';

describe('useLookedCardsResult action', () => {
  it('clears stale energy when the restored window has no public top card', () => {
    const G = createTestGameState({
      activeResolution: {
        lastRevealedCardReference: {
          cardId: 'prior',
          batchId: 1,
          ownerId: '0',
          sourceZone: 'deck',
          requiredEnergyProfiles: [{ requiredEnergy: 8, color: 'yellow' }],
        },
        deckWindows: {
          empty: {
            lookId: 'empty',
            visibility: 'reveal',
            sourceZone: 'deck',
            cards: [],
            exposedCardIds: [],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: [],
            orderedBucketResults: [],
          },
        },
      },
    });
    expect(
      useLookedCardsResultHandler(G, {
        type: 'useLookedCardsResult',
        lookId: 'empty',
        source: 'topRevealedCard',
      }),
    ).toBe(0);
    expect(G.activeResolution?.lastRevealedCardReference).toBeUndefined();
  });

  it('surfaces selectedCount for later executeIfCount logic', () => {
    const G = createTestGameState({
      activeResolution: {
        lastMovedCardCurrentBp: 5000,
        deckWindows: {
          'look-1': {
            lookId: 'look-1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [],
            exposedCardIds: ['c1', 'c2'],
            selectedCards: [createTestCard({ gameCardId: 'c1' })],
            selectedCardIds: ['c1'],
            selectedCount: 1,
            remainingCardIds: ['c2'],
            orderedBucketResults: [],
          },
        },
      },
    });

    const action: EffectAction = {
      type: 'useLookedCardsResult',
      lookId: 'look-1',
      source: 'selectedCount',
    };

    expect(useLookedCardsResultHandler(G, action)).toBe(1);
  });

  it('surfaces the top revealed card through lastMovedCard tracking', () => {
    const G = createTestGameState({
      activeResolution: {
        deckWindows: {
          'look-1': {
            lookId: 'look-1',
            visibility: 'reveal',
            sourceZone: 'deck',
            cards: [createTestCard({ gameCardId: 'c1' })],
            exposedCardIds: ['c1'],
            selectedCards: [],
            selectedCardIds: [],
            selectedCount: 0,
            remainingCardIds: ['c1'],
            revealResult: {
              cardIds: ['c1'],
              topCardId: 'c1',
            },
            orderedBucketResults: [],
          },
        },
      },
    });

    const action: EffectAction = {
      type: 'useLookedCardsResult',
      lookId: 'look-1',
      source: 'topRevealedCard',
    };

    expect(useLookedCardsResultHandler(G, action)).toBe(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('c1');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('deck');
    expect(G.activeResolution?.lastMovedCardCurrentBp).toBeUndefined();
  });

  it('surfaces the selected card through lastMovedCard tracking', () => {
    const G = createTestGameState({
      activeResolution: {
        deckWindows: {
          'look-1': {
            lookId: 'look-1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [createTestCard({ gameCardId: 'c1' })],
            exposedCardIds: ['c1'],
            selectedCards: [createTestCard({ gameCardId: 'c1' })],
            selectedCardIds: ['c1'],
            selectedCount: 1,
            remainingCardIds: [],
            orderedBucketResults: [],
          },
        },
      },
    });

    const action: EffectAction = {
      type: 'useLookedCardsResult',
      lookId: 'look-1',
      source: 'selectedCards',
    };

    expect(useLookedCardsResultHandler(G, action)).toBe(1);
    expect(G.activeResolution?.lastMovedCardId).toBe('c1');
    expect(G.activeResolution?.lastMovedCardSourceZone).toBe('deck');
  });
});
