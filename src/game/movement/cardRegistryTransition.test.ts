import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { StorageAPI } from 'boardgame.io';
import { createGame } from '../createGame';
import { createCardRegistryStorage } from './cardRegistryStorage';
import { withRegistryMoves } from './registryGameMethod';
import { produce } from 'immer';
import { describe, expect, it, vi } from 'vitest';
import { cardAccess } from '../effectResolver/queries/cardAccess';
import { createTestCard, createTestGameState } from '../test/factories';
import { hydrateCardRegistry, normalizeCardRegistry } from './cardRegistry';
import {
  RegistryProjection,
  findRegistryMatch,
  withCardRegistryTransition,
} from './cardRegistryTransition';
import { cardStorage } from './cardStorage';

describe('registry-backed card moves', () => {
  it('finds moved cards and replacements immediately within the same draft', () => {
    const first = createTestCard({ gameCardId: 'first' });
    const second = createTestCard({ gameCardId: 'second' });
    const replacement = createTestCard({ gameCardId: 'replacement' });
    const source = createTestGameState();
    source.playerField.hand = [first, second];
    source.playerTwoField.frontLine = [];

    const G = hydrateCardRegistry(normalizeCardRegistry(source), new RegistryProjection());
    const moved = produce(G, (draft) => {
      withCardRegistryTransition(draft, () => {
        expect(findRegistryMatch(draft, 'first')?.zone).toBe('hand');
        const from = draft.playerField.hand;
        const to = draft.playerTwoField.frontLine;
        const removed = cardStorage.remove(from, 0);
        expect(cardAccess.getCard(draft, 'first')).toBeNull();
        expect(cardAccess.getLocation(draft, 'second')?.index).toBe(0);
        cardStorage.insert(to, removed);
        expect(cardAccess.getLocation(draft, 'first')).toEqual({
          playerId: '1',
          zone: 'frontLine',
          index: 0,
        });
        cardStorage.replaceAt(to, 0, replacement);
        expect(cardAccess.getCard(draft, 'first')).toBeNull();
        expect(cardAccess.getCard(draft, 'replacement')).toBe(to[0]);
      });
    });

    const saved = normalizeCardRegistry(moved);
    expect(saved.playerTwoField.frontLine).toEqual(['replacement']);
    expect(saved.cardsById.replacement.location).toEqual({
      kind: 'field',
      playerId: '1',
      zone: 'frontLine',
    });
    expect(Object.getOwnPropertySymbols(saved)).toEqual([]);
    expect(G.playerTwoField.frontLine).toEqual([]);
    expect(findRegistryMatch(G, 'first')).toBeUndefined();
  });

  it('tracks attachment changes and keeps direct cards ahead of temporary copies', () => {
    const G = createTestGameState();
    const child = createTestCard({ gameCardId: 'child' });
    const host = createTestCard({ gameCardId: 'host', cardsUnder: undefined });
    G.playerField.frontLine = [host];
    G.resolution = [createTestCard({ ...child, name: 'Resolution copy' })];
    const projected = hydrateCardRegistry(normalizeCardRegistry(G), new RegistryProjection());

    produce(projected, (draft) => {
      withCardRegistryTransition(draft, () => {
        expect(cardAccess.getLocation(draft, 'child')?.zone).toBe('resolution');
        const parent = draft.playerField.frontLine[0];
        cardStorage.insert(cardStorage.ensureAttachments(parent), [child]);
        expect(cardAccess.getLocation(draft, 'child')).toEqual({
          playerId: '0',
          zone: 'under',
          parentCardId: 'host',
          index: 0,
        });
        cardStorage.replaceZone(parent, 'cardsUnder', []);
        expect(cardAccess.getLocation(draft, 'child')?.zone).toBe('resolution');
        expect(cardAccess.getCard(draft, 'child')?.name).toBe('Resolution copy');
      });
    });
  });

  it('notices edits earlier in the transition and newly opened or closed windows', () => {
    const G = createTestGameState();
    const held = createTestCard({ gameCardId: 'held' });
    G.playerField.deck = [held];
    const projected = hydrateCardRegistry(normalizeCardRegistry(G), new RegistryProjection());

    produce(projected, (draft) => {
      withCardRegistryTransition(draft, () => {
        const cards = cardStorage.remove(draft.playerField.deck, 0);
        draft.activeResolution = {
          playerId: '0',
          deckWindows: {
            look: {
              lookId: 'look',
              sourceZone: 'deck',
              visibility: 'look',
              deckOwnerId: '1',
              cards,
              exposedCardIds: ['held'],
              selectedCards: [],
              selectedCardIds: [],
              selectedCount: 0,
              remainingCardIds: ['held'],
              orderedBucketResults: [],
            },
          },
        };
        expect(cardAccess.getLocation(draft, 'held')).toEqual({
          playerId: '1',
          zone: 'deckWindow',
          index: 0,
        });
        draft.activeResolution = undefined;
        expect(cardAccess.getCard(draft, 'held')).toBeNull();
      });
    });
  });
  it('runs the registry in an authoritative master move and leaves sync payloads compatible', async () => {
    const initial = createTestGameState();
    const card = createTestCard({ gameCardId: 'sync-card' });
    initial.playerField.hand = [card];
    const base = createGame({ playerOne: () => [], playerTwo: () => [] });
    const game = withRegistryMoves({
      name: 'registry-commit',
      setup: () => initial,
      disableUndo: true,
      playerView: base.playerView,
      moves: {
        commit: {
          client: false,
          move: ({ G }) => {
            expect(findRegistryMatch(G, card.gameCardId)?.zone).toBe('hand');
            cardStorage.insert(G.playerField.sidelined, cardStorage.remove(G.playerField.hand, 0));
            expect(findRegistryMatch(G, card.gameCardId)?.zone).toBe('sidelined');
          },
        },
      },
    });
    const local = Local();
    let backing: StorageAPI.Sync | undefined;
    const matchID = 'registry-commit';
    const client = Client({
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

    client.start();
    try {
      client.moves.commit();
      await vi.waitFor(() => {
        expect(client.store.getState().G.playerField.sidelined[0]?.gameCardId).toBe(
          card.gameCardId,
        );
      });
      const saved = backing?.fetch(matchID, { state: true }).state.G;
      expect(saved.playerField.sidelined).toEqual([card.gameCardId]);
      expect(saved.cardsById[card.gameCardId].location.zone).toBe('sidelined');
      expect(Object.getOwnPropertySymbols(client.store.getState().G)).toEqual([]);
      expect(client.getInitialState().G.playerField.hand[0].gameCardId).toBe(card.gameCardId);
    } finally {
      client.stop();
    }
  });
});
