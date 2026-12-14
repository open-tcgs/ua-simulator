import type { GameState, PlayCardAction } from '@core-types';

export function getPlayTargetPlayerId(
  G: GameState,
  action: PlayCardAction,
  sourcePlayerId: string,
): string {
  if (action.target !== 'opponentDecision') return sourcePlayerId;
  return sourcePlayerId === G.playerId ? (G.playerTwoId ?? '1') : (G.playerId ?? '0');
}
