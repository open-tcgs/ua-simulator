import { describe, expect, it } from 'vitest';
import { redactPrivateDeckWindowState } from './createGame';
import { redactPrivateLookRemainders } from './privateLookView';
import { createTestCard, createTestGameState } from './test/factories';

describe('private deck windows', () => {
  it('shows the current private opponent window only to its viewer', () => {
    const G = createTestGameState();
    const card = createTestCard({ gameCardId: 'opponent-top' });
    const window = {
      lookId: 'opponent',
      deckOwnerId: '1',
      privateViewerId: '1',
      visibility: 'look' as const,
      sourceZone: 'deck' as const,
      cards: [card],
      exposedCardIds: ['opponent-top'],
      remainingCardIds: ['opponent-top'],
      selectedCards: [],
      selectedCardIds: [],
      selectedCount: 0,
      orderedBucketResults: [],
    };
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'source',
      activeDeckWindowId: 'opponent',
      deckWindows: {
        opponent: window,
        own: {
          ...window,
          lookId: 'own',
          deckOwnerId: '0',
          privateViewerId: undefined,
          cards: [],
          exposedCardIds: [],
          remainingCardIds: [],
        },
      },
      validTargets: ['opponent-top', 'unrelated'],
      revealedCards: [card],
    };

    const owner = redactPrivateDeckWindowState(G, '1').activeResolution;
    expect(owner).toMatchObject({
      deckWindows: { opponent: { cards: [card] } },
      activeDeckWindowId: 'opponent',
      validTargets: ['opponent-top'],
    });
    expect(owner?.deckWindows?.own).toBeUndefined();

    for (const viewer of ['0', null]) {
      const view = redactPrivateDeckWindowState(G, viewer).activeResolution;
      expect(view?.deckWindows?.opponent).toBeUndefined();
      expect(view).toMatchObject({
        activeDeckWindowId: undefined,
        validTargets: undefined,
        revealedCards: undefined,
      });
    }
    expect(G.activeResolution.deckWindows?.opponent.cards).toEqual([card]);
  });

  it.each(['frontLine', 'sidelined'] as const)(
    'masks the opposing deck without an open window when the source is in %s',
    (zone) => {
      const G = createTestGameState();
      G.playerField[zone] = [
        createTestCard({
          abilities: [
            {
              id: 'look',
              timing: 'onPlayed',
              actions: [
                {
                  type: 'lookAtTopDeck',
                  lookId: 'opponent',
                  count: 1,
                  deckOwner: 'opponent',
                  visibility: 'look',
                  viewer: 'deckOwner',
                },
              ],
            },
          ],
        }),
      ];
      const card = createTestCard({ gameCardId: 'opponent-top', visibility: 'hidden' });
      G.playerTwoField.deck = [card];

      expect(redactPrivateLookRemainders(G, '0').playerTwoField.deck[0].gameCardId).toBe(
        'hidden-0',
      );
      expect(redactPrivateLookRemainders(G, null).playerTwoField.deck[0].gameCardId).toBe(
        'hidden-0',
      );
      expect(redactPrivateLookRemainders(G, '1').playerTwoField.deck).toEqual([card]);
      expect(G.playerTwoField.deck).toEqual([card]);
    },
  );
});
