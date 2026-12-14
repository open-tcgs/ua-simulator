import { GameState, ReducePlayCostAction } from '@core-types';
import { ResolverContext } from '../effectResolver/types';
import { resolveDynamicCount } from '../effectResolver/queries/resolveDynamicCount';

export const reducePlayCostHandler = (
  G: GameState,
  action: ReducePlayCostAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  _ctx?: ResolverContext,
) => {
  const reductionValue = action.reduction;
  const restrictions = action.restrictions ?? {};

  G.fieldEffects.push({
    type: 'playCostReduction',
    reduction: {
      ap: reductionValue?.ap,
      energy: reductionValue?.energy,
    },
    restrictions: action.dynamicEnergyMax
      ? {
          ...restrictions,
          energyMax: resolveDynamicCount(G, playerId, action.dynamicEnergyMax, sourceCardId),
        }
      : restrictions,
    sourceCardId,
    playerId,
    duration: 'turn',
    untilNextPlayOf: action.untilNextPlayOf,
    useLimit: action.useLimit,
    ...(action.useLimitPer ? { useLimitPer: action.useLimitPer, usedRequiredEnergy: [] } : {}),
    appliesTo: action.appliesTo,
    playStateOverride: action.playStateOverride,
  });

  return 1;
};
