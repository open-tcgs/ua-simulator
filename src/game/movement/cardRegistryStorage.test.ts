import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { State, StorageAPI } from 'boardgame.io';
import { describe, expect, it, vi } from 'vitest';
import { createGame } from '../createGame';
import {
  createTestAbility,
  createTestCard,
  createTestCtx,
  createTestGameState,
} from '../test/factories';
import { hydrateCardRegistry, normalizeCardRegistry } from './cardRegistry';
import { createCardRegistryStorage } from './cardRegistryStorage';

function afterJSON<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

describe('card registry storage', () => {
  it('preserves ordered field cards, attachments, abilities and private window snapshots', () => {
    const attachment = createTestCard({ gameCardId: 'attached' });
    const unit = createTestCard({
      gameCardId: '__proto__',
      cardsUnder: [attachment],
      abilities: [createTestAbility({ id: 'printed-instance' })],
      tempAbilities: [createTestAbility({ id: 'copied-instance' })],
    });
    const selected = createTestCard({ gameCardId: 'selected', visibility: 'private' });
    const placed = { ...selected, visibility: 'public' } as const;
    const resolving = createTestCard({ gameCardId: 'resolving' });
    const looked = createTestCard({ gameCardId: 'looked', visibility: 'private' });
    const G = createTestGameState({
      resolution: [resolving],
      activeResolution: {
        playerId: '0',
        deckWindows: {
          window: {
            lookId: 'window',
            deckOwnerId: '1',
            visibility: 'look',
            sourceZone: 'deck',
            cards: [looked],
            selectedCards: [selected],
            exposedCardIds: ['looked', 'selected'],
            selectedCardIds: ['selected'],
            selectedCount: 1,
            remainingCardIds: ['looked'],
            orderedBucketResults: [],
          },
        },
      },
    });
    G.playerField.frontLine = [unit];
    G.playerField.frontLine.length = 3;
    G.playerField.frontLine[2] = createTestCard({ gameCardId: 'slot-three' });
    G.playerTwoField.hand = [placed];

    const registry = afterJSON(normalizeCardRegistry(G));

    expect(registry.playerField.frontLine).toEqual(['__proto__', null, 'slot-three']);
    expect(registry.playerTwoField.hand).toEqual(['selected']);
    expect(registry.resolution).toEqual(['resolving']);
    expect(registry.activeResolution?.deckWindows?.window.cards).toEqual(['looked']);
    expect(registry.activeResolution?.deckWindows?.window.selectedCards).toEqual(['selected']);
    expect(registry.cardsById['__proto__'].card.cardsUnder).toEqual(['attached']);
    expect(registry.cardsById.attached.location).toEqual({
      kind: 'attached',
      parentId: '__proto__',
    });
    expect(registry.cardsById.selected.location).toEqual({
      kind: 'field',
      playerId: '1',
      zone: 'hand',
    });
    expect(registry.cardsById.looked.location).toEqual({
      kind: 'deckWindow',
      windowId: 'window',
      bucket: 'cards',
    });

    const hydrated = hydrateCardRegistry(registry);
    expect(JSON.stringify(hydrated)).toBe(JSON.stringify(G));
    expect(hydrated.playerField.frontLine).not.toHaveProperty('1');
    expect(hydrateCardRegistry(G)).toBe(G);

    expectPrivateWindowViews(G, hydrated);
  });

  function expectPrivateWindowViews(G: ReturnType<typeof createTestGameState>, hydrated: typeof G) {
    const game = createGame({ playerOne: () => [], playerTwo: () => [] });
    const ctx = createTestCtx();
    expect(afterJSON(game.playerView?.({ G: hydrated, ctx, playerID: '0' }))).toEqual(
      afterJSON(game.playerView?.({ G, ctx, playerID: '0' })),
    );
    for (const playerID of ['1', null]) {
      const view = game.playerView?.({ G: hydrated, ctx, playerID });
      expect(view?.activeResolution?.deckWindows).toEqual({});
      expect(view).not.toHaveProperty('cardsById');
    }
  }

  it('rejects a broken reference instead of silently dropping a card', () => {
    const registry = normalizeCardRegistry(createTestGameState());
    registry.playerField.deck[0] = 'missing';
    expect(() => hydrateCardRegistry(registry)).toThrow(/Invalid card registry reference.*missing/);
  });

  it('can stop registry writes and still read current and initial snapshots', async () => {
    const G = createTestGameState();
    const deck = G.playerField.deck;
    const drawn = deck[0];
    const state: State = {
      G,
      ctx: createTestCtx(),
      _stateID: 10,
      _undo: [],
      _redo: [],
      plugins: {},
    };
    let saved = state;
    const initialState = { ...state, G: normalizeCardRegistry(G) };
    const backing: StorageAPI.Async = {
      type: () => 1,
      connect: vi.fn(),
      createMatch: vi.fn(),
      setState: vi.fn(async (_id: string, update: State) => {
        saved = afterJSON(update);
      }),
      async fetch<O extends StorageAPI.FetchOpts>(_id: string, opts: O) {
        return {
          ...(opts.state && { state: saved }),
          ...(opts.initialState && { initialState }),
        } as StorageAPI.FetchResult<O>;
      },
      setMetadata: vi.fn(),
      listMatches: vi.fn(),
      wipe: vi.fn(),
    };
    const db = createCardRegistryStorage(backing);
    const original = await db.fetch('legacy', { state: true });
    expect(original.state.G).toBe(G);

    await db.setState(
      'legacy',
      {
        ...state,
        _stateID: 11,
        G: {
          ...G,
          playerField: { ...G.playerField, deck: deck.slice(1), hand: [drawn] },
        },
      },
      [],
    );

    expect(saved.G.playerField.hand).toEqual([drawn.gameCardId]);
    expect(saved.G.cardsById[drawn.gameCardId].location).toEqual({
      kind: 'field',
      playerId: '0',
      zone: 'hand',
    });
    expect(saved.G.playerField.deck).not.toContain(drawn.gameCardId);
    expect(backing.setState).toHaveBeenCalledWith('legacy', expect.anything(), []);
    const restarted = createCardRegistryStorage(backing, { writeRegistry: false });
    const loaded = await restarted.fetch('legacy', { state: true, initialState: true });
    expect(loaded.state._stateID).toBe(11);
    expect(loaded.state.G.playerField.hand).toEqual([afterJSON(drawn)]);
    expect(loaded.state.G).not.toHaveProperty('cardsById');
    expect(afterJSON(loaded.initialState.G)).toEqual(afterJSON(G));

    expect(Object.getOwnPropertySymbols(loaded.state.G)).not.toEqual([]);
    await restarted.setState('legacy', { ...loaded.state, _stateID: 12 }, []);
    const written = vi.mocked(backing.setState).mock.lastCall?.[1];
    expect(written && Object.getOwnPropertySymbols(written.G)).toEqual([]);
    expect(saved.G.playerField.hand).toEqual([afterJSON(drawn)]);
    expect(saved.G).not.toHaveProperty('cardsById');
    expect(initialState.G.cardsById).toBeDefined();
  });

  it('commits ordered IDs through the boardgame.io master and syncs legacy payloads', async () => {
    const makeDeck = (playerId: string) =>
      Array.from({ length: 50 }, (_, i) => createTestCard({ gameCardId: `${playerId}-${i}` }));
    const game = createGame({ playerOne: () => makeDeck('p0'), playerTwo: () => makeDeck('p1') });
    const local = Local();
    let backing: StorageAPI.Sync | undefined;
    const matchID = 'card-registry-storage';
    const first = Client({
      game,
      matchID,
      playerID: '0',
      multiplayer: (options) => {
        const transport = local(options);
        backing = transport.master.storageAPI as StorageAPI.Sync;
        transport.master.storageAPI = createCardRegistryStorage(backing);
        return transport;
      },
    });
    first.start();
    try {
      expect(backing?.fetch(matchID, { state: true }).state.G.cardsById).toBeDefined();
      const state = first.store.getState();
      expect(typeof state.G.playerField.deck[0].gameCardId).toBe('string');
      expect(state.G).not.toHaveProperty('cardsById');
      expect(first.getInitialState().G).not.toHaveProperty('cardsById');
      first.moves.submitDeck(makeDeck('submitted'));
      await vi.waitFor(() => {
        const saved = backing?.fetch(matchID, { state: true }).state;
        expect(saved?.G.p1DeckSubmitted).toBe(true);
        expect(saved?.G.playerField.deck[0]).toEqual(expect.any(String));
      });
      expect(first.store.getState().G.p1DeckSubmitted).toBe(true);
      expect(first.store.getState().G).not.toHaveProperty('cardsById');
      expect(
        backing?.fetch(matchID, { initialState: true }).initialState.G.cardsById,
      ).toBeDefined();
    } finally {
      first.stop();
    }
  });
});
