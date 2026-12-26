import { describe, expect, it } from 'vitest';
import { createGame, redactPrivateDeckWindowState } from './createGame';
import { redactPrivateLookRemainders } from './privateLookView';
import { createTestAbility, createTestCard, createTestGameState } from './test/factories';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { useLookedCardsResultHandler } from './actions/useLookedCardsResult';
import { placeRemainingLookedCardsStep } from './effectResolver/deckWindow/placement';
import { handleMoveLookedCardsStep } from './moves/deckOrdering/selection';
import type { GameState } from '../types/gameState/state';
import type { LookAtTopDeckAction, MoveLookedCardsAction } from '../types/actions/deckWindow';
import type { Ctx } from 'boardgame.io';

const look: LookAtTopDeckAction = {
  type: 'lookAtTopDeck',
  lookId: 'opponent',
  count: 2,
  deckOwner: 'opponent',
  visibility: 'look',
  viewer: 'deckOwner',
};

function project(G: GameState, playerID: string | null): GameState {
  return createGame({} as Parameters<typeof createGame>[0]).playerView!({
    G,
    ctx: { currentPlayer: '0' } as Ctx,
    playerID,
  });
}

function openOpponentLook(G: GameState) {
  G.playerTwoField.deck = ['other-card', 'private-top'].map((gameCardId) =>
    createTestCard({ gameCardId, visibility: 'hidden' }),
  );
  lookAtTopDeckHandler(G, look, 'source', '0');
  return G.activeResolution!;
}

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
      const card = createTestCard({
        gameCardId: 'opponent-top',
        cardNumber: 'TEST-002',
        name: 'Private Test Card',
        visibility: 'hidden',
        abilities: [createTestAbility({ actions: [{ type: 'draw', count: 1 }] })],
      });
      G.playerTwoField.deck = [card];

      for (const viewer of ['0', null]) {
        expect(redactPrivateLookRemainders(G, viewer).playerTwoField.deck[0]).toMatchObject({
          gameCardId: 'hidden-0',
          cardNumber: 'hidden',
          name: 'Face-down card',
          abilities: [],
        });
      }
      expect(redactPrivateLookRemainders(G, '1').playerTwoField.deck).toEqual([card]);
      expect(G.playerTwoField.deck).toEqual([card]);
    },
  );

  it('clears a last-moved alias only for viewers who cannot see its card', () => {
    const G = createTestGameState();
    const active = openOpponentLook(G);
    useLookedCardsResultHandler(G, {
      type: 'useLookedCardsResult',
      lookId: look.lookId,
      source: 'remainingCards',
    });
    const privateId = active.lastMovedCardId;
    expect(privateId).toBeDefined();
    expect(project(G, '1').activeResolution?.lastMovedCardId).toBe(privateId);
    for (const viewer of ['0', null]) {
      expect(JSON.stringify(project(G, viewer))).not.toContain(privateId);
    }
    active.lastMovedCardId = 'unrelated';
    expect(project(G, '0').activeResolution?.lastMovedCardId).toBe('unrelated');
  });

  it('preserves the resolver’s next targeting prompt after the owner finishes placement', () => {
    const G = createTestGameState();
    const active = openOpponentLook(G);
    active.deckWindows![look.lookId].isComplete = true;
    active.ability = createTestAbility({
      actions: [look, { type: 'sideline', target: 'choice', count: 1 }],
    });
    active.actionIndex = 1;
    G.playerTwoField.frontLine = [
      createTestCard({ gameCardId: 'other-card', visibility: 'public' }),
    ];
    active.validTargets = ['legal-one', 'other-card', 'private-top'];
    active.targets = ['legal-one'];
    active.selectedTargets = ['legal-one', 'private-top'];

    expect(project(G, '0').activeResolution).toMatchObject({
      activeDeckWindowId: undefined,
      validTargets: ['legal-one', 'other-card'],
      targets: ['legal-one'],
      selectedTargets: ['legal-one'],
    });
    expect(project(G, '0').activeResolution?.deckWindows?.opponent).toBeUndefined();
    expect(project(G, null).activeResolution?.validTargets).toBeUndefined();
  });

  it.each(['choice', 'nested choice', 'under-card'] as const)(
    'masks deck snapshots before and after a private look (%s)',
    (sourcePath) => {
      const G = createTestGameState();
      const branch = { id: 'look', description: 'Look', actions: [look] };
      const ability = createTestAbility({
        actions: sourcePath === 'under-card' ? [look] : [],
        choices:
          sourcePath === 'choice'
            ? [branch]
            : sourcePath === 'nested choice'
              ? [{ id: 'choose', description: 'Choose', actions: [], choices: [branch] }]
              : undefined,
      });
      const source = createTestCard({ gameCardId: 'source', abilities: [ability] });
      G.playerField.frontLine = [source];
      const cards = ['bottom', 'top'].map((gameCardId) =>
        createTestCard({ gameCardId, visibility: 'hidden' }),
      );
      G.playerTwoField.deck = cards;

      const assertProtected = (order: typeof cards) => {
        for (const viewer of ['0', null]) {
          expect(project(G, viewer).playerTwoField.deck.map((card) => card.gameCardId)).toEqual([
            'hidden-0',
            'hidden-1',
          ]);
        }
        expect(project(G, '1').playerTwoField.deck).toEqual(order);
      };
      assertProtected(cards);

      const placement = {
        type: 'placeRemainingLookedCards',
        lookId: look.lookId,
        destination: 'bottom',
        orderMode: 'chooseOrder',
      } as const;
      lookAtTopDeckHandler(G, look, 'source', '0');
      const active = G.activeResolution!;
      const reversed = ['top', 'bottom'];
      expect(placeRemainingLookedCardsStep(G, '1', active, placement, reversed)).toMatchObject({
        selectionCount: 0,
      });
      G.activeResolution = undefined;
      if (sourcePath === 'under-card') {
        G.playerField.frontLine = [createTestCard({ cardsUnder: [source] })];
      }
      const after = G.playerTwoField.deck;
      expect(after.map((card) => card.gameCardId)).toEqual(reversed);
      assertProtected(after);
    },
  );

  it('keeps an explicitly private selection hidden in hand after the window closes', () => {
    const G = createTestGameState();
    const active = openOpponentLook(G);
    const select: MoveLookedCardsAction = {
      type: 'moveLookedCards',
      lookId: look.lookId,
      destination: 'hand',
      selectionMin: 1,
      selectionMax: 1,
      selectedVisibility: 'private',
    };
    expect(handleMoveLookedCardsStep(G, '1', active, select, ['private-top'], [])).toEqual({
      selectionCount: 1,
    });
    for (const resolution of [active, undefined]) {
      G.activeResolution = resolution;
      const hand = G.playerTwoField.hand;
      expect(project(G, '1').playerTwoField.hand).toEqual(hand);
      for (const viewer of ['0', null]) {
        const view = project(G, viewer);
        expect(view.playerTwoField.hand).toHaveLength(hand.length);
        expect(view.playerTwoField.hand.at(-1)?.name).toBe('Face-down card');
        expect(JSON.stringify(view)).not.toContain('private-top');
      }
    }
  });
});
