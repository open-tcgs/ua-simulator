import { GameState, ModifyEnergyGenerationMultiplierAction } from '@core-types';

export const modifyEnergyGenerationMultiplierHandler = (
  G: GameState,
  action: ModifyEnergyGenerationMultiplierAction,
  sourceCardId: string,
  playerId: string,
): number => {
  const multiplier = action.multiplier;
  if (!multiplier || multiplier <= 0) return 0;

  G.fieldEffects.push({
    type: 'energyGenerationMultiplier',
    multiplier,
    duration: action.duration,
    playerId,
    sourceCardId,
  });

  return 1;
};
