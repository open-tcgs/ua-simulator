import { optionalCardDefinition } from '../selectors/cardDefinitionResolver';
import type { GameState } from '../../types/gameState/state';
import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { LongFormMove, StorageAPI } from 'boardgame.io';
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
        expect(optionalCardDefinition(cardAccess.getCard(draft, 'child'))?.name).toBe('Resolution copy');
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

  it.each(['slots', 'zones'])('keeps transferred attachment mappings when swapping %s', (mode) => {
    const game = createTestGameState();
    game.playerField.frontLine = [
      createTestCard({
        gameCardId: 'front',
        cardsUnder: [createTestCard({ gameCardId: 'front-attachment' })],
      }),
    ];
    game.playerField.energyLine = [
      createTestCard({
        gameCardId: 'energy',
        cardsUnder: [createTestCard({ gameCardId: 'energy-attachment' })],
      }),
    ];
    const projected = hydrateCardRegistry(normalizeCardRegistry(game), new RegistryProjection());

    produce(projected, (draft) => {
      withCardRegistryTransition(draft, () => {
        const field = draft.playerField;
        const [front] = field.frontLine;
        const [energy] = field.energyLine;
        expect(cardAccess.getCard(draft, 'energy-attachment')).toBe(energy.cardsUnder?.[0]);

        if (mode === 'slots') {
          cardStorage.replaceAt(field.frontLine, 0, energy);
          cardStorage.replaceAt(field.energyLine, 0, front);
        } else {
          cardStorage.replaceZone(field, 'frontLine', [energy]);
          cardStorage.replaceZone(field, 'energyLine', [front]);
        }

        expect(cardAccess.getCard(draft, 'energy-attachment')).toBe(energy.cardsUnder?.[0]);
        expect(cardAccess.getContainer(draft, 'front-attachment')?.container).toBe(
          front.cardsUnder,
        );
        expect(cardAccess.getLocation(draft, 'energy-attachment')).toMatchObject({
          zone: 'under',
          parentCardId: 'energy',
          index: 0,
        });
        cardStorage.replaceZone(energy, 'cardsUnder', [
          createTestCard({ gameCardId: 'new-child' }),
        ]);
        expect(cardAccess.getCard(draft, 'energy-attachment')).toBeNull();
        expect(cardAccess.getCard(draft, 'new-child')).toBe(energy.cardsUnder?.[0]);
      });
    });
  });

  it('preserves a private hand entry on restore and clears it on transfer', () => {
    const game = createTestGameState();
    game.playerField.hand = [
      createTestCard({
        gameCardId: 'private-card',
        privateWindowHandEntry: true,
      }),
    ];
    const projected = hydrateCardRegistry(normalizeCardRegistry(game), new RegistryProjection());

    produce(projected, (draft) => {
      withCardRegistryTransition(draft, () => {
        const field = draft.playerField;
        expect(cardAccess.getLocation(draft, 'private-card')?.zone).toBe('hand');
        const picked = cardStorage.remove(field.hand, 0);
        expect(cardAccess.getCard(draft, 'private-card')).toBeNull();
        cardStorage.restore(field.hand, picked, 0);

        expect(cardAccess.getLocation(draft, 'private-card')).toMatchObject({
          zone: 'hand',
          index: 0,
        });
        expect(cardAccess.getCard(draft, 'private-card')?.privateWindowHandEntry).toBe(true);
        cardStorage.insert(field.sidelined, cardStorage.remove(field.hand, 0));

        expect(cardAccess.getLocation(draft, 'private-card')).toMatchObject({
          zone: 'sidelined',
          index: 0,
        });
        expect(cardAccess.getCard(draft, 'private-card')?.privateWindowHandEntry).toBeUndefined();
      });
    });
  });

  it('shares the updated index with a nested transition on the same draft', () => {
    const game = createTestGameState();
    game.playerField.hand = ['first-in-hand', 'second-in-hand'].map((gameCardId) =>
      createTestCard({ gameCardId }),
    );
    const projected = hydrateCardRegistry(normalizeCardRegistry(game), new RegistryProjection());

    produce(projected, (draft) => {
      withCardRegistryTransition(draft, () => {
        expect(cardAccess.getLocation(draft, 'first-in-hand')?.index).toBe(0);
        withCardRegistryTransition(draft, () => {
          cardStorage.remove(draft.playerField.hand, 0);
        });
        expect(cardAccess.getLocation(draft, 'first-in-hand')).toBeNull();
        expect(cardAccess.getLocation(draft, 'second-in-hand')?.index).toBe(0);
      });
    });
  });

  it.each(['game', 'stage'])(
    'runs a %s move in the master with compatible sync payloads',
    async (level) => {
      const initial = createTestGameState();
      const card = createTestCard({ gameCardId: 'sync-card' });
      initial.playerField.hand = [card];
      const base = createGame({ playerOne: () => [], playerTwo: () => [] });
      const commit: LongFormMove<GameState> = {
        client: false,
        move: ({ G }) => {
          expect(findRegistryMatch(G, card.gameCardId)?.zone).toBe('hand');
          cardStorage.insert(G.playerField.sidelined, cardStorage.remove(G.playerField.hand, 0));
          expect(findRegistryMatch(G, card.gameCardId)?.zone).toBe('sidelined');
        },
      };
      const game = withRegistryMoves({
        name: 'registry-commit',
        setup: () => initial,
        disableUndo: true,
        playerView: base.playerView,
        ...(level === 'game'
          ? { moves: { commit } }
          : {
              turn: {
                activePlayers: { currentPlayer: 'testStage' },
                stages: { testStage: { moves: { commit } } },
              },
            }),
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
    },
  );
});
