import { findCardById } from '../queries/findCardById';
import { findCardContainer } from '../queries/findCardContainer';
import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';

export const restCheckHandler: ConditionHandler<ConditionBranch<'restCheck'>> = (
  G,
  condition,
  sourceCardId,
) => {
  const container = findCardContainer(G, sourceCardId);
  if (container && container.zone !== 'frontLine' && container.zone !== 'energyLine') {
    return false;
  }
  const card = findCardById(G, sourceCardId);
  if (!card) return false;
  const expectedRest = Number(condition.value);
  return compare(card.restForDuration, condition.operator || '==', expectedRest);
};
