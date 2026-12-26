import { AddEffectiveTypeAction, GameState } from '@core-types';
import { ResolverContext } from '../effectResolver/types';

/**
 * Materializes a resolving effective-type treatment as a field effect. Static
 * continuous treatments are instead evaluated directly by effectiveCardType.
 */
export const addEffectiveTypeHandler = (
  G: GameState,
  action: AddEffectiveTypeAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  _ctx?: ResolverContext,
): number => {
  if (!action.duration) return 0;

  G.fieldEffects.push({
    type: 'effectiveCardType',
    effectiveType: action.effectiveType,
    restrictions: action.restrictions,
    ...(action.abilitySourceRestrictions
      ? { abilitySourceRestrictions: action.abilitySourceRestrictions }
      : {}),
    targetZones: action.targetZones,
    sourceCardId,
    playerId,
    duration: action.duration,
  });

  return 1;
};
