import type { Game, PlayerID, SyncInfo } from 'boardgame.io';
import { getFilterPlayerView } from 'boardgame.io/internal';
import type { LeanCardState } from '../types/gameState/leanCardState';

/** boardgame.io projects the current state on sync but forwards initialState verbatim.
 * Call this on the transport's sync payload before its normal player-view filter. */
export function projectLeanInitialSync(
  game: Game<LeanCardState>,
  playerID: PlayerID | null,
  sync: SyncInfo,
): SyncInfo {
  if (!sync.initialState) return sync;
  const opening = getFilterPlayerView(game)(playerID, {
    type: 'update',
    args: ['', sync.initialState],
  });
  if (opening.type !== 'update') throw new Error('Expected a projected opening snapshot');
  return { ...sync, initialState: opening.args[1] };
}
