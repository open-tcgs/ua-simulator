import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getGameCardId } from '../../selectors/cardRuntime';
import { findCardContainer } from './findCardContainer';
import { matchesRestrictions } from './matchesRestrictions';

export type TargetedFieldEffect = {
  targetMode: 'restriction' | 'snapshot';
  targetCardIds?: string[];
  targetRestrictions?: CardRestrictions;
  playerId: string;
  sourceCardId: string;
};

export function matchesFieldEffectTarget(
  G: GameState,
  candidate: CardInstance,
  effect: TargetedFieldEffect,
): boolean {
  if (
    effect.targetMode === 'snapshot' &&
    !effect.targetCardIds?.includes(getGameCardId(candidate))
  ) {
    return false;
  }

  const restrictions = effect.targetRestrictions;
  if (!restrictions) return true;
  if (hasKeywordPredicateRestriction(restrictions)) return false;
  if (!matchesCurrentZone(G, candidate, restrictions)) return false;

  return matchesRestrictions(candidate, restrictions, {
    G,
    playerId: effect.playerId,
    sourceCardId: effect.sourceCardId,
    skipProtectionCheck: true,
  });
}

function matchesCurrentZone(
  G: GameState,
  candidate: CardInstance,
  restrictions: CardRestrictions,
): boolean {
  if (!restrictions.zones?.length) return true;

  const container = findCardContainer(G, getGameCardId(candidate));
  return !!container && restrictions.zones.some((zone) => zone === container.zone);
}

function hasKeywordPredicateRestriction(restrictions: CardRestrictions): boolean {
  if (restrictions.hasEffectiveKeyword) return true;
  return (restrictions.anyOf ?? []).some(hasKeywordPredicateRestriction);
}
