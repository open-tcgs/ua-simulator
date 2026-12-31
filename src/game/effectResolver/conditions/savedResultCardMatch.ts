import { getCompletedResultCardIds } from '../../actions/saveActionResult';
import { findCardById } from '../queries/findCardById';
import { getDepartedCardRequiredEnergy } from '../queries/getLastKnownFieldRequiredEnergy';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionBranch, ConditionHandler } from './types';

export const savedResultCardMatchHandler: ConditionHandler<
  ConditionBranch<'savedResultCardMatch'>
> = (G, condition, sourceCardId, playerId) => {
  const resultIds = getCompletedResultCardIds(G, condition.resultKey, condition.playEvent);
  if (!resultIds?.length) return false;

  return resultIds.some((cardId) => {
    const card = findCardById(G, cardId);
    if (!card) return false;
    return matchesRestrictions(card, condition.restrictions, {
      G,
      sourceCardId,
      playerId,
      effectiveEnergy: getDepartedCardRequiredEnergy(G, cardId),
    });
  });
};
