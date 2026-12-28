import { createMatch, ProcessGameConfig } from 'boardgame.io/internal';
import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import type { StorageAPI } from 'boardgame.io';
import { expect, it } from 'vitest';
import type { LeanCardState } from '../types/gameState/leanCardState';
import { createGame } from './createGame';
import { createLeanGame } from './createLeanGame';
import { projectLeanInitialSync } from './leanMatchSync';
import { createTestCard } from './test/factories';

function wire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

it('sets up and plays a turn on lean master state, then resumes a saved match with legacy clients', () => {
  const definition = createTestCard({ cardNumber: 'LEAN-LIFECYCLE', abilities: [] });
  const makeDeck = (prefix: string) =>
    Array.from({ length: 50 }, (_, i) => ({ ...definition, gameCardId: `${prefix}-${i}` }));
  const defaults = { playerOne: () => makeDeck('p0'), playerTwo: () => makeDeck('p1') };
  const seed = 'lean-lifecycle';
  const setupData = { p1Deck: defaults.playerOne(), p2Deck: defaults.playerTwo() };
  const clientGame = { ...createGame(defaults), seed };
  const serverGame = {
    ...createLeanGame(defaults, (number) =>
      number === definition.cardNumber ? definition : undefined,
    ),
    seed,
  };
  const matchID = 'lean-lifecycle';
  const fetchOpts = { initialState: true, state: true, metadata: true, log: true } as const;
  const clients: ReturnType<typeof Client<ReturnType<NonNullable<typeof clientGame.setup>>>>[] = [];
  const connect = (
    game: typeof clientGame | typeof serverGame,
    save?: StorageAPI.FetchResult<typeof fetchOpts>,
  ) => {
    const local = Local({ storageKey: save ? 'restored' : 'original' });
    let backing!: StorageAPI.Sync;
    const started = (['0', '1', undefined] as const).map((playerID, index) => {
      const client = Client({
        game: clientGame,
        matchID,
        playerID,
        multiplayer: (options) => {
          const transport = local({ ...options, game: ProcessGameConfig(game), gameKey: game });
          backing = transport.master.storageAPI as StorageAPI.Sync;
          if (game === serverGame && index === 0) {
            const api = transport.master.transportAPI;
            const send = api.send;
            api.send = (payload) =>
              send(
                payload.type === 'sync'
                  ? {
                      ...payload,
                      args: [
                        payload.args[0],
                        projectLeanInitialSync(
                          serverGame,
                          payload.playerID ?? null,
                          payload.args[1],
                        ),
                      ],
                    }
                  : payload,
              );
          }
          if (index === 0) {
            const match =
              save ??
              createMatch({ game, numPlayers: 2, unlisted: true, setupData: wire(setupData) });
            if ('setupDataError' in match) throw new Error(match.setupDataError);
            backing.createMatch(matchID, match);
            if (save) backing.setState(matchID, save.state, save.log);
          }
          return transport;
        },
      });
      client.start();
      clients.push(client);
      return client;
    });
    return { clients: started, fetch: () => backing.fetch(matchID, fetchOpts) };
  };

  try {
    const lean = connect(serverGame);
    const legacy = connect(clientGame);
    const views = (match: typeof lean) => match.clients.map((client) => wire(client.getState()?.G));
    const current = () => lean.fetch().state.G as LeanCardState;
    const compare = () => {
      expect(views(lean)).toEqual(views(legacy));
      for (const client of lean.clients)
        expect(client.getState()?.G).not.toHaveProperty('cardsById');
    };
    const select = (match: typeof lean, seat: string) => match.clients[Number(seat)];
    const act = (seat: string, move: string, ...args: unknown[]) => {
      const before = lean.fetch().state._stateID;
      select(lean, seat).moves[move](...args);
      select(legacy, seat).moves[move](...args);
      expect(lean.fetch().state._stateID).toBeGreaterThan(before);
      compare();
    };

    compare();
    expect(current().leanCardStateVersion).toBe(1);
    const first = lean.fetch().state.G.preGame.winner;
    act(first, 'chooseTurnOrder', 'first');
    act('0', 'confirmHand');
    act('1', 'mulligan');
    expect(lean.fetch().state.ctx.phase).toBe('play');
    expect(current().playerField.life).toHaveLength(7);
    expect(current().playerTwoField.life).toHaveLength(7);

    const fieldKey = first === '0' ? 'playerField' : 'playerTwoField';
    const played = current()[fieldKey].hand[0]!;
    act(first, 'playToEnergy', first, played);
    expect(current()[fieldKey].energyLine).toContain(played);
    act(first, 'endMain');
    act(first, 'endCombat');
    act(first, 'endTurn');
    const second = first === '0' ? '1' : '0';
    expect(lean.fetch().state.ctx.currentPlayer).toBe(second);

    const saved = wire(lean.fetch());
    for (const snapshot of [saved.initialState, saved.state]) {
      const G = snapshot.G as LeanCardState;
      expect(G.leanCardStateVersion).toBe(1);
      expect(G.playerField.deck.every((id) => typeof id === 'string')).toBe(true);
      expect(G.cardsById[played].card).not.toHaveProperty('abilities');
      expect(G.cardsById[played].card).not.toHaveProperty('name');
    }

    const restored = connect(serverGame, saved);
    expect(views(restored)).toEqual(views(legacy));
    expect(restored.fetch()).toEqual(saved);
    for (let index = 0; index < restored.clients.length; index++) {
      expect(wire(restored.clients[index].getInitialState().G)).toEqual(
        wire(
          clientGame.playerView!({
            ...legacy.clients[index].getInitialState(),
            playerID: index < 2 ? String(index) : null,
          }),
        ),
      );
    }

    const secondField = second === '0' ? 'playerField' : 'playerTwoField';
    const resumedPlay = (saved.state.G as LeanCardState)[secondField].hand[0];
    const resume = (seat: string, move: string, ...args: unknown[]) => {
      const before = restored.fetch().state._stateID;
      select(restored, seat).moves[move](...args);
      select(legacy, seat).moves[move](...args);
      expect(restored.fetch().state._stateID).toBeGreaterThan(before);
      expect(views(restored)).toEqual(views(legacy));
    };
    resume(second, 'playToEnergy', second, resumedPlay);
    expect(restored.fetch().state._stateID).toBeGreaterThan(saved.state._stateID);
    expect(restored.fetch().state.G[secondField].energyLine).toContain(resumedPlay);
    const top = (restored.fetch().state.G as LeanCardState)[fieldKey].deck.at(-1);
    resume(second, 'endMain');
    resume(second, 'endCombat');
    resume(second, 'endTurn');
    expect(restored.fetch().state.ctx.turn).toBe(saved.state.ctx.turn + 1);
    expect(restored.fetch().state.G[fieldKey].hand).toContain(top);
    expect(restored.fetch().state.G[fieldKey].deck).not.toContain(top);
    resume(first, 'moveToFrontLine', played, first);
    expect(restored.fetch().state.G[fieldKey].frontLine).toContain(played);
  } finally {
    clients.forEach((client) => client.stop());
  }
});
