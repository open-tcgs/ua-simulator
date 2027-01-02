import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';
import { underCardVisibilityMatches } from '../queries/underCardVisibility';

function getCardsUnderForCondition(
  G: Parameters<ConditionHandler<ConditionBranch<'cardsUnderCount'>>>[0],
  condition: ConditionBranch<'cardsUnderCount'>,
  sourceCardId: string,
  context?: Parameters<ConditionHandler<ConditionBranch<'cardsUnderCount'>>>[4],
) {
  if (
    condition.checkProperty === 'triggeringCardPreviousState' ||
    (context?.triggeringCardPreviousState && sourceCardId === context.triggeringCardId)
  ) {
    return context?.triggeringCardPreviousState?.cardsUnder ?? [];
  }
  const card = findCardById(G, sourceCardId);
  return card?.cardsUnder ?? [];
}

export const cardsUnderCountHandler: ConditionHandler<ConditionBranch<'cardsUnderCount'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const cardsUnder = getCardsUnderForCondition(G, condition, sourceCardId, context);
  const { visibility, ...restrictions } = condition.restrictions ?? {};
  const matchingCount = condition.restrictions
    ? cardsUnder.filter(
        (underCard) =>
          underCardVisibilityMatches(underCard, visibility) &&
          matchesRestrictions(underCard, restrictions, {
            G,
            playerId,
            sourceCardId,
            skipProtectionCheck: true,
          }),
      ).length
    : cardsUnder.length;

  return compare(matchingCount, condition.operator, condition.value);
};

