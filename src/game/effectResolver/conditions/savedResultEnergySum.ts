import { optionalCardDefinition } from '../../selectors/cardDefinitionResolver';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { compare } from '../compare';
import { findCardById } from '../queries/findCardById';
import { getRevealedEnergy } from '../queries/getRevealedEnergy';
import { ConditionBranch, ConditionHandler } from './types';

export const savedResultEnergySumHandler: ConditionHandler<
  ConditionBranch<'savedResultEnergySum'>
> = (G, condition, sourceCardId) => {
  const cardIds = new Set(getSavedActionResult(G, condition.resultKey));
  const revealedEnergy = getRevealedEnergy(G, condition.effectiveFromRevealedLookId, sourceCardId);
  const total = [...cardIds].reduce(
    (sum, cardId) =>
      sum + (revealedEnergy.get(cardId) ?? optionalCardDefinition(findCardById(G, cardId))?.requiredEnergy ?? 0),
    0,
  );
  return compare(total, condition.operator, condition.value);
};
