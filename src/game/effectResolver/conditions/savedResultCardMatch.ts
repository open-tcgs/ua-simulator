import { getCompletedResultCardIds } from '../../actions/saveActionResult';
import { findCardById } from '../queries/findCardById';
import { findCardContainer } from '../queries/findCardContainer';
import { getLastKnownFieldRequiredEnergy } from '../queries/getLastKnownFieldRequiredEnergy';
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
    const container = findCardContainer(G, cardId);
    const isDeparted =
      !container || (container.zone !== 'frontLine' && container.zone !== 'energyLine');
    const effectiveEnergy = isDeparted ? getLastKnownFieldRequiredEnergy(G, cardId) : undefined;

    return matchesRestrictions(card, condition.restrictions, {
      G,
      sourceCardId,
      playerId,
      effectiveEnergy,
    });
  });
};
