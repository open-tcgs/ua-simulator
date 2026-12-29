import { Client } from 'boardgame.io/client';
import type { State } from 'boardgame.io';
import type { GameState } from '@core-types';

type BoardgameIoClient = ReturnType<typeof Client>;

interface InMemoryLikeStorage {
  wipe?: (matchID: string) => void;
  state?: Map<string, State<GameState>>;
  initial?: Map<string, unknown>;
  metadata?: Map<string, unknown>;
  log?: Map<string, unknown>;
}

interface ClientTransportLike {
  transport?: {
    master?: {
      storageAPI?: InMemoryLikeStorage;
    };
  };
}

interface ActiveMatchHandle {
  dispose: () => void;
}

const activeMatches = new Set<ActiveMatchHandle>();

export function getLocalMatchState(client: BoardgameIoClient, matchID: string): State<GameState> {
  const state = (
    client as unknown as ClientTransportLike
  ).transport?.master?.storageAPI?.state?.get(matchID);
  if (!state) throw new Error('Missing authoritative state for local test match ' + matchID);
  return state;
}

function clearStorageForMatch(client: BoardgameIoClient, matchID: string): void {
  const storage = (client as unknown as ClientTransportLike).transport?.master?.storageAPI;
  if (!storage) return;

  storage.wipe?.(matchID);

  const storageMaps = [storage.state, storage.initial, storage.metadata, storage.log];
  for (const map of storageMaps) {
    if (map instanceof Map) {
      map.delete(matchID);
    }
  }
}

/**
 * Registers active boardgame.io clients for a test match and returns an
 * idempotent disposer that stops them and purges their InMemory match entry.
 */
export function registerIntegrationMatchClients(
  matchID: string,
  clients: readonly BoardgameIoClient[],
): () => void {
  let disposed = false;

  const handle: ActiveMatchHandle = {
    dispose: () => {
      if (disposed) return;
      disposed = true;
      activeMatches.delete(handle);

      for (const client of clients) {
        client.stop();
        clearStorageForMatch(client, matchID);
      }
    },
  };

  activeMatches.add(handle);
  return handle.dispose;
}

/**
 * Stops all active test clients and clears their retained InMemory match state.
 */
export function disposeActiveIntegrationMatches(): void {
  for (const handle of [...activeMatches]) {
    handle.dispose();
  }
}

export function getActiveIntegrationMatchCount(): number {
  return activeMatches.size;
}
