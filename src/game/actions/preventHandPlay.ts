import { GameState, PreventHandPlayAction } from '@core-types';
import { ResolverContext } from '../effectResolver/types';

export const preventHandPlayHandler = (
  G: GameState,
  action: PreventHandPlayAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  ctx?: ResolverContext,
): number => {
  const duration = action.duration ?? 'turn';
  if (duration === 'turn') {
    G.fieldEffects.push({
      type: 'playRestriction',
      originZone: 'hand',
      ...(action.cardType ? { cardType: action.cardType } : {}),
      playerId,
      sourceCardId,
      sourceAbilityId: ctx?.sourceAbilityId,
      duration: 'untilTurnChanges',
    });
  }
  return lastCount;
};
