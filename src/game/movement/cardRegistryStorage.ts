import { RegistryProjection } from './cardRegistryTransition';
import type { State, StorageAPI } from 'boardgame.io';
import type { GameState } from '../../types/gameState/state';
import {
  hydrateCardRegistry,
  isCardRegistryGameState,
  normalizeCardRegistry,
} from './cardRegistry';

export function encodeCardRegistrySnapshot(state: State): State {
  if (isCardRegistryGameState(state.G)) return state;
  return { ...state, G: normalizeCardRegistry(state.G) };
}

export function decodeCardRegistrySnapshot(state: State, projectForRules = false): State<GameState> {
  const G = hydrateCardRegistry(state.G, projectForRules ? new RegistryProjection() : undefined);
  return G === state.G ? state : { ...state, G };
}

function decodeFetch<T extends { state?: State; initialState?: State }>(result: T): T {
  return {
    ...result,
    ...(result.state && { state: decodeCardRegistrySnapshot(result.state, true) }),
    ...(result.initialState && { initialState: decodeCardRegistrySnapshot(result.initialState) }),
  };
}

/**
 * Store Union Arena snapshots in registry form while exposing legacy snapshots
 * to the master, including the initial state that boardgame.io sends on sync.
 * The backing store must treat G as opaque and this wrapper must be the reader
 * for every snapshot written through it.
 */
export function createCardRegistryStorage(storage: StorageAPI.Sync): StorageAPI.Sync;
export function createCardRegistryStorage(storage: StorageAPI.Async): StorageAPI.Async;
export function createCardRegistryStorage(
  storage: StorageAPI.Sync | StorageAPI.Async,
): StorageAPI.Sync | StorageAPI.Async;
export function createCardRegistryStorage(
  storage: StorageAPI.Sync | StorageAPI.Async,
): StorageAPI.Sync | StorageAPI.Async {
  if (storage.type() === 0) {
    const sync = storage as StorageAPI.Sync;
    return {
      type: () => sync.type(),
      connect: () => sync.connect(),
      createMatch: (id, options) =>
        sync.createMatch(id, {
          ...options,
          initialState: encodeCardRegistrySnapshot(options.initialState),
        }),
      setState: (id, state, log) => sync.setState(id, encodeCardRegistrySnapshot(state), log),
      fetch: (id, options) => decodeFetch(sync.fetch(id, options)),
      setMetadata: (id, metadata) => sync.setMetadata(id, metadata),
      listMatches: (options) => sync.listMatches(options),
      wipe: (id) => sync.wipe(id),
    };
  }

  const async = storage as StorageAPI.Async;
  return {
    type: () => async.type(),
    connect: () => async.connect(),
    createMatch: (id, options) =>
      async.createMatch(id, {
        ...options,
        initialState: encodeCardRegistrySnapshot(options.initialState),
      }),
    setState: (id, state, log) => async.setState(id, encodeCardRegistrySnapshot(state), log),
    fetch: async (id, options) => decodeFetch(await async.fetch(id, options)),
    setMetadata: (id, metadata) => async.setMetadata(id, metadata),
    listMatches: (options) => async.listMatches(options),
    wipe: (id) => async.wipe(id),
  };
}
