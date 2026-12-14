import { ConditionBranch, ConditionHandler } from './types';
import { findCardById } from '../queries/findCardById';
import { findCardContainer } from '../queries/findCardContainer';
import { matchesRestrictions } from '../queries/matchesRestrictions';

/**
 * Uses the post-split context identity rather than scanning sideline cards.
 */
export const directReturnedRaidBaseRestrictionHandler: ConditionHandler<
  ConditionBranch<'directReturnedRaidBaseRestriction'>
> = (G, condition, _sourceCardId, playerId, context) => {
  if (!context?.wasRaidTopReturnReplacement || !context.directBaseId) return false;
  if (context.directBaseResultingZone !== 'sidelined') return false;

  const directBase = findCardById(G, context.directBaseId);
  const container = findCardContainer(G, context.directBaseId);
  if (!directBase || container?.zone !== 'sidelined' || container.playerId !== playerId)
    return false;

  return matchesRestrictions(directBase, condition.restrictions, {
    G,
    playerId,
    sourceCardId: context.returnedTopId,
    skipProtectionCheck: true,
  });
};
