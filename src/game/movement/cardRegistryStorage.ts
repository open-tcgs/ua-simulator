import { encodePlacementForSave, restorePlacementFromSave } from './placementSnapshot';
import { RegistryProjection, withoutRegistryProjection } from './cardRegistryTransition';
import type { State, StorageAPI } from 'boardgame.io';
import type { GameState } from '../../types/gameState/state';
import {
  hydrateCardRegistry,
  isCardRegistryGameState,
  normalizeCardRegistry,
} from './cardRegistry';

export function encodeCardRegistrySnapshot(state: State): State {
  // Restoring a placement can leave the card registry normalized.
  const G = encodePlacementForSave(state.G);
  if (isCardRegistryGameState(G)) return G === state.G ? state : { ...state, G };
  return { ...state, G: normalizeCardRegistry(G) };
}

export function decodeCardRegistrySnapshot(
  state: State,
  projectForRules = false,
): State<GameState> {
  const hydrated = hydrateCardRegistry(
    state.G,
    projectForRules ? new RegistryProjection() : undefined,
  );
  const G = restorePlacementFromSave(
    projectForRules ? hydrated : withoutRegistryProjection(hydrated),
  );
  return G === state.G ? state : { ...state, G };
}

function encodeHydratedSnapshot(state: State): State {
  const hydrated = decodeCardRegistrySnapshot(state);
  const G = encodePlacementForSave(hydrated.G);
  return G === hydrated.G ? hydrated : { ...hydrated, G };
}

function decodeFetch<T extends { state?: State; initialState?: State }>(result: T): T {
  return {
    ...result,
    ...(result.state && { state: decodeCardRegistrySnapshot(result.state, true) }),
    ...(result.initialState && { initialState: decodeCardRegistrySnapshot(result.initialState) }),
  };
}

type CardRegistryStorageOptions = { writeRegistry?: boolean };

/**
 * Hydrates current and initial snapshots on every read. To stop registry
 * writes, keep the adapter installed and pass { writeRegistry: false }.
 * Existing registry snapshots still require a compatible reader, including
 * initial snapshots which the backing store may never rewrite.
 */
export function createCardRegistryStorage(
  storage: StorageAPI.Sync,
  options?: CardRegistryStorageOptions,
): StorageAPI.Sync;
export function createCardRegistryStorage(
  storage: StorageAPI.Async,
  options?: CardRegistryStorageOptions,
): StorageAPI.Async;
export function createCardRegistryStorage(
  storage: StorageAPI.Sync | StorageAPI.Async,
  options?: CardRegistryStorageOptions,
): StorageAPI.Sync | StorageAPI.Async;
export function createCardRegistryStorage(
  storage: StorageAPI.Sync | StorageAPI.Async,
  { writeRegistry = true }: CardRegistryStorageOptions = {},
): StorageAPI.Sync | StorageAPI.Async {
  const prepareWrite = writeRegistry ? encodeCardRegistrySnapshot : encodeHydratedSnapshot;
  if (storage.type() === 0) {
    const sync = storage as StorageAPI.Sync;
    return {
      type: () => sync.type(),
      connect: () => sync.connect(),
      createMatch: (id, options) =>
        sync.createMatch(id, {
          ...options,
          initialState: prepareWrite(options.initialState),
        }),
      setState: (id, state, log) => sync.setState(id, prepareWrite(state), log),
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
        initialState: prepareWrite(options.initialState),
      }),
    setState: (id, state, log) => async.setState(id, prepareWrite(state), log),
    fetch: async (id, options) => decodeFetch(await async.fetch(id, options)),
    setMetadata: (id, metadata) => async.setMetadata(id, metadata),
    listMatches: (options) => async.listMatches(options),
    wipe: (id) => async.wipe(id),
  };
}
