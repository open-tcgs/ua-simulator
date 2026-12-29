import { Client } from 'boardgame.io/client';
import { Local } from 'boardgame.io/multiplayer';
import { testGame } from './testGame';
import { nanoid } from 'nanoid';
import { GameState } from '@core-types';
import { registerIntegrationMatchClients } from './driver/matchLifecycle';

type TestClient = ReturnType<typeof Client<GameState>>;

export async function setupClient(
  initialState?: Partial<GameState>,
  game = testGame,
): Promise<{ p0: TestClient; p1: TestClient }> {
  const matchID = nanoid();
  const spec = {
    game,
    numPlayers: 2,
    // Local reuses the master (and its player callbacks) when the storage key matches.
    multiplayer: Local({ storageKey: matchID }),
    matchID,
  };

  const p0 = Client({ ...spec, playerID: '0' });
  const p1 = Client({ ...spec, playerID: '1' });

  const dispose = registerIntegrationMatchClients(matchID, [p0, p1]);
  try {
    p0.start();
    p1.start();

    // Standard wait for initialization
    await waitForSync();

    if (initialState) {
      // 1. Force into Play phase first if needed to unlock moves
      if (initialState.setupComplete) {
        p0.moves.forcePlayPhase();
        await waitForSync();
      }

      // 2. Inject G (State injection should be pure)
      p0.moves.setGameState({ ...initialState, stage: 'main' });
      await waitForSync();

      // 3. Advance turn if needed
      if (initialState.playerId === '1') {
        p0.moves.debugForceEndTurn();
        await waitForSync();
      }

      // 4. Force specific stage at the very end
      if (initialState.stage && initialState.stage !== 'main') {
        const actingPlayer = initialState.playerId === '1' ? p1 : p0;
        actingPlayer.moves.forceStage(initialState.stage);
        await waitForSync();
      }
    }

    return { p0, p1 };
  } catch (error) {
    dispose();
    throw error;
  }
}

// Local() uses in-memory storage and delivers updates within the current turn.
// Yield through pending microtasks even for rejected moves, which have no state change.
export const waitForSync = () => new Promise<void>((resolve) => setImmediate(resolve));
