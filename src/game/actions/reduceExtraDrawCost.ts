import { GameState, ReduceExtraDrawCostAction } from '@core-types';
import { ResolverContext } from '../effectResolver/types';

export const reduceExtraDrawCostHandler = (
  _G: GameState,
  action: ReduceExtraDrawCostAction,
  _sourceCardId: string,
  _playerId: string,
  _lastCount: number,
  _ctx?: ResolverContext,
) => {
  return action.amount ?? 1;
};
