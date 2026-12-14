import { Field, GameState } from '@core-types';
export function getOpponentField(G: GameState, playerID: string): Field {
  return playerID === G.playerId ? G.playerTwoField : G.playerField;
}
