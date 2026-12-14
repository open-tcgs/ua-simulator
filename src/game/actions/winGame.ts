import type { GameState, WinGameAction } from '@core-types';
import type { ResolutionResult } from '../effectResolver/types';

function opponentOf(G: GameState, playerId: string): string {
  if (playerId === G.playerId && G.playerTwoId) return G.playerTwoId;
  if (G.playerTwoId && playerId === G.playerTwoId && G.playerId) return G.playerId;
  return playerId === '0' ? '1' : '0';
}

export const winGameHandler = (
  G: GameState,
  action: WinGameAction,
  sourceCardId: string,
  playerId: string,
): ResolutionResult => {
  if (!G.pendingGameEnd) {
    G.pendingGameEnd = {
      winner: action.winner === 'opponent' ? opponentOf(G, playerId) : playerId,
      reason: 'cardEffect',
      sourceCardId,
    };
  }

  G.pendingAbilities = [];
  G.triggerBuffer = [];
  G.activeResolution = undefined;
  G.pendingPlayCard = undefined;
  G.postResolutionAction = undefined;

  return { status: 'COMPLETE', playerId };
};
