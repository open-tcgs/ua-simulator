import { GameState } from '@core-types';

export const alwaysHandler = (
  _G: GameState,
  _condition: unknown,
  _sourceCardId: string,
  _playerId: string,
): boolean => {
  return true;
};
