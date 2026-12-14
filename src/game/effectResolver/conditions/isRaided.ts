import { findCardById } from '../queries/findCardById';
import { ConditionBranch, ConditionHandler } from './types';

export const isRaidedHandler: ConditionHandler<ConditionBranch<'isRaided'>> = (
  G,
  condition,
  sourceCardId,
  _playerId,
  context,
) => {
  const currentCard = findCardById(G, sourceCardId);
  const expectedv2 = condition.value !== undefined ? condition.value : true;
  const isRaided =
    condition.checkProperty === 'triggeringCardPreviousState'
      ? !!context?.triggeringCardPreviousState?.isRaided
      : !!currentCard?.isRaided || !!currentCard?.raidedCard;
  return isRaided === expectedv2;
};
