import { getCompletedResultCardIds } from '../../actions/saveActionResult';
import { compare } from '../compare';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionBranch, ConditionHandler } from './types';

export const savedResultCountHandler: ConditionHandler<ConditionBranch<'savedResultCount'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const resultIds = getCompletedResultCardIds(G, condition.resultKey, condition.playEvent);
  const matchingCount = condition.restrictions
    ? resultIds.filter((cardId) => {
        const card = findCardById(G, cardId);
        return (
          !!card && matchesRestrictions(card, condition.restrictions, { G, sourceCardId, playerId })
        );
      }).length
    : resultIds.length;

  return compare(matchingCount, condition.operator, condition.value);
};
