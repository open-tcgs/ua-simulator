import { ChooseScalarAction, GameState } from '@core-types';
import { ResolutionResult } from '../effectResolver/types';

export const chooseScalarHandler = (
  G: GameState,
  action: ChooseScalarAction,
  _sourceCardId: string,
  playerId: string,
): number | ResolutionResult => {
  const savedValue = G.activeResolution?.savedScalarResults?.[action.resultKey];
  if (savedValue !== undefined) return savedValue;

  if (G.activeResolution) {
    G.activeResolution.scalarChoice = {
      resultKey: action.resultKey,
      min: action.min,
      max: action.max,
      options: action.options,
    };
  }

  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'chooseScalar',
    playerId,
  };
};
