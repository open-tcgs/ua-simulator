import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { expect, it, vi } from 'vitest';
import { createGame } from './createGame';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from './test/factories';
import type { EffectAction } from '../types/actions/publicTypes';
import type { LookAtTopDeckAction } from '../types/actions/deckWindow';

const privateLook: LookAtTopDeckAction = {
  type: 'lookAtTopDeck',
  lookId: 'private-look',
  count: 2,
  visibility: 'look',
  deckOwner: 'opponent',
  viewer: 'deckOwner',
};
const first = 'test-card-one';
const second = 'test-card-two';

function matchClients(actions: EffectAction[], deltaState = false) {
  const source = createTestCard({
    gameCardId: 'window-source',
    abilities: [createTestAbility({ timing: 'onPlayed', actions })],
  });
  const game = createGame({ playerOne: () => [], playerTwo: () => [] });
  game.deltaState = deltaState;
  const play = game.phases!.play;
  game.phases = { play: { ...play, start: true, turn: { ...play.turn, onBegin: undefined } } };
  game.setup = () =>
    createTestGameState({
      setupComplete: true,
      phase: 'play',
      stage: 'main',
      turnPlayerId: '0',
      playerField: createTestField({
        hand: [source],
        life: [createTestCard()],
        apAvailable: 1,
      }),
      playerTwoField: createTestField({
        life: [createTestCard()],
        deck: [first, second].map((gameCardId) =>
          createTestCard({ gameCardId, visibility: 'hidden' }),
        ),
      }),
    });
  const multiplayer = Local();
  return (playerID: string | null) =>
    Client({ game, multiplayer, playerID: playerID ?? undefined, debug: false });
}

type MatchClient = ReturnType<ReturnType<typeof matchClients>>;

async function connect(client: MatchClient) {
  client.start();
  await vi.waitFor(() => expect(client.getState()).not.toBeNull());
}

function lookedCardPlayArgs(client: MatchClient) {
  const entry = client
    .getState()!
    .log.find(
      (item) =>
        item.action.type === 'MAKE_MOVE' && item.action.payload.type === 'resolveLookedCardPlay',
    );
  if (entry?.action.type !== 'MAKE_MOVE') throw new Error('Missing looked-card play log entry');
  return entry.action.payload.args;
}

it.each(['update', 'patch'] as const)(
  'filters private remainder order from %s and sync logs',
  async (delivery) => {
    const createClient = matchClients(
      [
        privateLook,
        { type: 'playLookedCards', lookId: privateLook.lookId, selectionMin: 0, selectionMax: 1 },
        {
          type: 'placeRemainingLookedCards',
          lookId: privateLook.lookId,
          destination: 'bottom',
          orderMode: 'chooseOrder',
        },
      ],
      delivery === 'patch',
    );
    const resolver = createClient('0');
    const owner = createClient('1');
    const spectator = createClient(null);
    const clients = [resolver, owner, spectator];
    try {
      for (const client of clients) await connect(client);
      resolver.moves.playToLine('0', 'window-source', 'frontLine');
      await vi.waitFor(() =>
        expect(owner.getState()!.ctx.activePlayers?.['1']).toBe('orderDeckCards'),
      );
      const decision = owner.getState()!.G.activeResolution!.resolutionDecision;
      const args = { lookId: privateLook.lookId, remainderOrder: [second, first] };
      owner.moves.resolveLookedCardPlay(args, decision);
      await vi.waitFor(() => expect(lookedCardPlayArgs(owner)).toEqual([args, decision]));
      await vi.waitFor(() => expect(lookedCardPlayArgs(resolver)).toBeNull());
      await vi.waitFor(() => expect(lookedCardPlayArgs(spectator)).toBeNull());
      expect(owner.getState()!.G.playerTwoField.deck.map((card) => card.gameCardId)).toEqual([
        'hidden-playerTwoField-0',
        'hidden-playerTwoField-1',
      ]);
      for (const viewer of ['0', '1', null]) {
        const reconnecting = createClient(viewer);
        clients.push(reconnecting);
        await connect(reconnecting);
        expect(lookedCardPlayArgs(reconnecting)).toEqual(viewer === '1' ? [args, decision] : null);
      }
    } finally {
      for (const client of clients) client.stop();
    }
  },
);

it.each(['reveal', 'look'] as const)(
  'keeps legal candidates in a later authorized %s of the same cards',
  async (visibility) => {
    const createClient = matchClients([
      privateLook,
      {
        type: 'placeRemainingLookedCards',
        lookId: privateLook.lookId,
        destination: 'top',
        orderMode: 'chooseOrder',
      },
      { type: 'lookAtTopDeck', lookId: 'later-look', count: 2, deckOwner: 'opponent', visibility },
      {
        type: 'moveLookedCards',
        lookId: 'later-look',
        destination: 'hand',
        selectionMin: 1,
        selectionMax: 1,
      },
    ]);
    const resolver = createClient('0');
    const owner = createClient('1');
    try {
      await connect(resolver);
      await connect(owner);
      resolver.moves.playToLine('0', 'window-source', 'frontLine');
      await vi.waitFor(() =>
        expect(owner.getState()!.ctx.activePlayers?.['1']).toBe('orderDeckCards'),
      );
      owner.moves.orderCards({ order: [second, first], position: 'top' });

      await vi.waitFor(() =>
        expect(resolver.getState()!.G.activeResolution?.activeDeckWindowId).toBe('later-look'),
      );
      const active = resolver.getState()!.G.activeResolution!;
      expect(active.deckWindows?.[privateLook.lookId]).toBeUndefined();
      expect(active.deckWindows?.['later-look'].exposedCardIds).toEqual([second, first]);
      expect(active.validTargets).toEqual([second, first]);
      resolver.moves.orderCards({ selectedIds: [first], order: [], position: 'top' });
      await vi.waitFor(() =>
        expect(owner.getState()!.G.playerTwoField.hand.map((card) => card.gameCardId)).toContain(
          first,
        ),
      );
    } finally {
      resolver.stop();
      owner.stop();
    }
  },
);
