import { Field, GameState } from '@core-types';
export function getPlayerField(G: GameState, playerID: string): Field {
  return playerID === G.playerId ? G.playerField : G.playerTwoField;
}
