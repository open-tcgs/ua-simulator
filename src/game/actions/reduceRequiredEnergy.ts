import { GameState, ReduceRequiredEnergyAction } from '@core-types';
import { getEffectiveActionValue } from '../effectResolver/queries/getEffectiveActionValue';

export const reduceRequiredEnergyHandler = (
  G: GameState,
  action: ReduceRequiredEnergyAction,
  sourceCardId: string,
  playerId: string,
): number => {
  // Chosen-base discounts are live payment rules, not stored modifiers.
  if (action.raidBaseRestrictions) return 0;
  const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
  const reduction = value !== undefined ? Number(value) : 1;

  G.fieldEffects.push({
    type: 'modifyRequiredEnergy',
    value: reduction,
    targetRestrictions: action.restrictions ?? {},
    sourceCardId,
    playerId,
    duration: action.duration === 'untilStartOfNextTurn' ? 'untilStartOfNextTurn' : 'turn',
  });

  return 1;
};
