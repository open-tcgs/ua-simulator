import { optionalCardDefinition } from './selectors/cardDefinitionResolver';
import { describe, expect, it } from 'vitest';
import { createGame, redactPrivateDeckWindowState } from './createGame';
import { redactOrderedDecks } from './privateLookView';
import { createTestAbility, createTestCard, createTestGameState } from './test/factories';
import { lookAtTopDeckHandler } from './actions/lookAtTopDeck';
import { useLookedCardsResultHandler } from './actions/useLookedCardsResult';
import { placeRemainingLookedCardsStep } from './effectResolver/deckWindow/placement';
import { handleMoveLookedCardsStep } from './moves/deckOrdering/selection';
import { revealHandler } from './actions/reveal';
import { sidelineHandler } from './actions/sideline';
import { moveCard } from './movement/movement';
import { getDeckWindowDecisionOwnerId } from './effectResolver/deckWindow/ownership';
import type { GameState } from '../types/gameState/state';
import type { LookAtTopDeckAction, MoveLookedCardsAction } from '../types/actions/deckWindow';
import type { RevealAction, SidelineAction } from '../types/actions/families';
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

function takePrivateCard(G: GameState) {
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
  return active;
}

function expectOpponentDeckProtected(G: GameState, ids: string[]) {
  const protectedDeck = ids.map((_, index) => 'hidden-playerTwoField-' + index);
  for (const viewer of ['0', '1', null]) {
    expect(project(G, viewer).playerTwoField.deck.map((card) => card.gameCardId)).toEqual(
      protectedDeck,
    );
  }
  expect(G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual(ids);
}

const ownLook: LookAtTopDeckAction = {
  type: 'lookAtTopDeck',
  lookId: 'own',
  count: 1,
  visibility: 'look',
};

describe('private deck windows', () => {
  it('does not grant an opponent a decision or a snapshot for a private look', () => {
    const G = createTestGameState();
    G.playerField.deck = [createTestCard({ gameCardId: 'secret', visibility: 'hidden' })];
    lookAtTopDeckHandler(G, ownLook, 'source', '0');
    const active = G.activeResolution!;
    active.ability = createTestAbility({
      actions: [
        ownLook,
        {
          type: 'moveLookedCards',
          lookId: 'own',
          destination: 'bottom',
          decisionOwner: 'opponentOfDeckOwner',
          selectionMin: 1,
          selectionMax: 1,
        },
      ],
    });
    active.actionIndex = 1;
    expect(getDeckWindowDecisionOwnerId(G, '0')).toBe('0');
    expect(active.deckWindows?.own.revealResult).toBeUndefined();
    expect(project(G, '1').activeResolution?.deckWindows?.own).toBeUndefined();
    expect(project(G, null).activeResolution?.deckWindows?.own).toBeUndefined();
  });

  it('protects deck snapshots before and after a look printed only in an optional fallback', () => {
    const G = createTestGameState();
    G.playerField.frontLine = [
      createTestCard({
        abilities: [
          createTestAbility({
            optional: true,
            optionalFallback: { description: 'Let the deck owner look', actions: [look] },
          }),
        ],
      }),
    ];
    const cards = ['bottom', 'top'].map((gameCardId) =>
      createTestCard({ gameCardId, visibility: 'hidden' }),
    );
    G.playerTwoField.deck = cards;

    expectOpponentDeckProtected(G, ['bottom', 'top']);
    lookAtTopDeckHandler(G, look, 'source', '0');
    expectOpponentDeckProtected(G, []);
    expect(
      placeRemainingLookedCardsStep(
        G,
        '1',
        G.activeResolution!,
        {
          type: 'placeRemainingLookedCards',
          lookId: look.lookId,
          destination: 'bottom',
          orderMode: 'chooseOrder',
        },
        ['top', 'bottom'],
      ),
    ).toMatchObject({ selectionCount: 0 });
    G.activeResolution = undefined;
    expectOpponentDeckProtected(G, ['top', 'bottom']);
  });

  it('keeps deck protection while the only source is detached in an ordinary look', () => {
    const G = createTestGameState();
    const source = createTestCard({
      gameCardId: 'source-in-deck',
      visibility: 'hidden',
      abilities: [createTestAbility({ actions: [look] })],
    });
    G.playerField.deck = [source];
    G.playerTwoField.deck = [createTestCard({ gameCardId: 'opponent-card', visibility: 'hidden' })];

    expectOpponentDeckProtected(G, ['opponent-card']);
    lookAtTopDeckHandler(G, ownLook, 'other-source', '0');
    expect(G.playerField.deck).toEqual([]);
    expect(G.activeResolution?.deckWindows?.own.cards).toEqual([source]);
    expectOpponentDeckProtected(G, ['opponent-card']);
    expect(
      placeRemainingLookedCardsStep(
        G,
        '0',
        G.activeResolution!,
        {
          type: 'placeRemainingLookedCards',
          lookId: ownLook.lookId,
          destination: 'top',
        },
        [],
      ),
    ).toMatchObject({ selectionCount: 0 });
    G.activeResolution = undefined;
    expectOpponentDeckProtected(G, ['opponent-card']);
  });

  it('projects the current action’s window when another window opened later', () => {
    const G = createTestGameState();
    const active = openOpponentLook(G);
    G.playerField.deck = [createTestCard({ gameCardId: 'own-top', visibility: 'hidden' })];
    lookAtTopDeckHandler(G, ownLook, 'source', '0');
    active.ability = createTestAbility({
      actions: [
        look,
        ownLook,
        {
          type: 'moveLookedCards',
          lookId: look.lookId,
          destination: 'hand',
          selectionMin: 1,
          selectionMax: 1,
        },
      ],
    });
    active.actionIndex = 2;
    active.targets = ['private-top'];
    active.selectedTargets = ['private-top'];
    active.validTargets = ['other-card', 'private-top'];
    expect(active.activeDeckWindowId).toBe('own');
    expect(getDeckWindowDecisionOwnerId(G, '0')).toBe('1');

    const owner = project(G, '1').activeResolution!;
    expect(Object.keys(owner.deckWindows!)).toEqual(['opponent']);
    expect(owner).toMatchObject({
      activeDeckWindowId: 'opponent',
      targets: ['private-top'],
      selectedTargets: ['private-top'],
      validTargets: ['other-card', 'private-top'],
    });
    for (const viewer of ['0', null]) {
      const view = project(G, viewer);
      expect(view.activeResolution?.activeDeckWindowId).toBeUndefined();
      expect(view.activeResolution?.validTargets).toBeUndefined();
      expect(JSON.stringify(view)).not.toContain('private-top');
    }
  });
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

      expect(redactOrderedDecks(G).playerTwoField.deck[0]).toMatchObject({
        gameCardId: 'hidden-playerTwoField-0',
        cardNumber: 'hidden',
        name: 'Face-down card',
        abilities: [],
      });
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

      const assertProtected = (order: typeof G.playerTwoField.deck) => {
        expectOpponentDeckProtected(
          G,
          order.map((card) => card.gameCardId),
        );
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
    const active = takePrivateCard(G);
    for (const resolution of [active, undefined]) {
      G.activeResolution = resolution;
      const hand = G.playerTwoField.hand;
      expect(project(G, '1').playerTwoField.hand.map((card) => card.gameCardId)).toEqual(
        hand.map((card) => card.gameCardId),
      );
      expect(hand.at(-1)?.privateWindowHandEntry).toBe(true);
      for (const viewer of ['0', null]) {
        const view = project(G, viewer);
        expect(view.playerTwoField.hand).toHaveLength(hand.length);
        expect(optionalCardDefinition(view.playerTwoField.hand.at(-1))?.name).toBe('Face-down card');
        expect(JSON.stringify(view)).not.toContain('private-top');
      }
    }
  });

  it('exposes a privately acquired card when a later reservation reveals it for discard', () => {
    const G = createTestGameState();
    takePrivateCard(G);
    G.playerTwoField.hand.push(createTestCard({ gameCardId: 'reserved', visibility: 'private' }));
    const reserve: RevealAction = {
      type: 'reveal',
      sourceZone: 'hand',
      target: 'opponentDecision',
      keepHidden: 1,
      saveResultAs: 'revealed-hand',
    };
    const discard: SidelineAction = {
      type: 'sideline',
      target: 'choice',
      restrictions: { zones: ['hand'], targetField: 'opponent', savedResultKey: 'revealed-hand' },
    };
    G.activeResolution = {
      playerId: '0',
      sourceCardId: 'hand-reveal-source',
      ability: createTestAbility({ actions: [reserve, discard] }),
      actionIndex: 0,
    };

    expect(
      revealHandler(G, { ...reserve, chosenTargets: ['reserved'] }, 'hand-reveal-source', '0', 0),
    ).toBeGreaterThan(0);
    G.activeResolution.actionIndex = 1;
    G.activeResolution.validTargets = ['private-top'];
    const view = project(G, '0');
    expect(view.activeResolution?.validTargets).toEqual(['private-top']);
    expect(view.playerTwoField.hand.map((card) => card.gameCardId)).toContain('private-top');
    expect(view.playerTwoField.hand.map((card) => card.gameCardId)).not.toContain('reserved');
    expect(
      sidelineHandler(
        G,
        { ...discard, chosenTargets: ['private-top'] },
        'hand-reveal-source',
        '0',
        0,
      ),
    ).toBe(1);
    expect(G.playerTwoField.sidelined.map((card) => card.gameCardId)).toContain('private-top');
  });

  it('keeps a private hand entry during an in-place private reveal', () => {
    const G = createTestGameState();
    takePrivateCard(G);
    G.activeResolution = undefined;
    expect(
      revealHandler(
        G,
        {
          type: 'reveal',
          sourceZone: 'hand',
          isPublic: false,
          chosenTargets: ['private-top'],
          restrictions: { targetField: 'opponent' },
        },
        'private-reveal-source',
        '0',
        0,
      ),
    ).toBe(1);
    const card = G.playerTwoField.hand.find((candidate) => candidate.gameCardId === 'private-top');
    expect(card?.privateWindowHandEntry).toBe(true);
    expect(
      project(G, '0').playerTwoField.hand.map((candidate) => candidate.gameCardId),
    ).not.toContain('private-top');
  });

  it('publishes a later public deck-to-hand receipt for the same instance', () => {
    const G = createTestGameState();
    takePrivateCard(G);
    G.activeResolution = undefined;
    moveCard(G, 'private-top', 'deck', 'return-source');
    const nextLook = { ...ownLook, visibility: 'reveal' } as const;
    lookAtTopDeckHandler(G, nextLook, 'second-source', '1');
    const active = G.activeResolution!;
    expect(
      handleMoveLookedCardsStep(
        G,
        '1',
        active,
        {
          type: 'moveLookedCards',
          lookId: nextLook.lookId,
          destination: 'hand',
          selectionMin: 1,
          selectionMax: 1,
        },
        ['private-top'],
        [],
      ),
    ).toEqual({ selectionCount: 1 });
    G.activeResolution = undefined;
    const view = project(G, '0');
    expect(view.playerTwoField.hand.map((card) => card.gameCardId)).toContain('private-top');
    expect(
      view.turnHistory.events.filter(
        (event) =>
          event.type === 'movedToZone' &&
          event.cardId === 'private-top' &&
          event.from === 'deck' &&
          event.to === 'hand',
      ),
    ).toHaveLength(1);
  });
});
