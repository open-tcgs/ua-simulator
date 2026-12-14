import { CardInstance, GameState } from '@core-types';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { matchesRestrictions } from './matchesRestrictions';
import { hasActionField, RestrictionAction } from './actionLike';
import { isAreaTarget } from './resolveTargetIds';
import { isInteractiveAction } from '../logic/interactiveActions';
import { applyCandidateBpRangeModifiers } from '../bpRangeModifiers';

export function checkRestrictions(
  G: GameState,
  card: CardInstance,
  action: RestrictionAction,
  sourceCardId: string,
  playerId: string,
): boolean {
  const base = getEffectiveRestrictions(G, action, sourceCardId, playerId);
  const r = isInteractiveAction(action)
    ? applyCandidateBpRangeModifiers(G, base, playerId, sourceCardId, card)
    : base;
  const isArea = hasActionField(action, 'target') && isAreaTarget(action.target);
  return matchesRestrictions(card, r, {
    G,
    sourceCardId,
    playerId,
    actionType: action.type,
    isAreaEffect: isArea,
  });
}
