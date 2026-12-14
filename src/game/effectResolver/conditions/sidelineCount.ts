import { getVirtualZoneCountBonus } from '../queries/virtualZoneCountBonus';
import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { compare } from '../compare';
import { getCountContribution } from '../queries/countContribution';
import { ConditionBranch, ConditionHandler } from './types';

export const sidelineCountHandler: ConditionHandler<ConditionBranch<'sidelineCount'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const field =
    condition.targetField === 'opponent'
      ? getOpponentField(G, playerId)
      : getPlayerField(G, playerId);
  const cards = field.sidelined;
  const matchingCards = condition.restrictions
    ? cards.filter((card) =>
        matchesRestrictions(card, condition.restrictions, {
          G,
          playerId,
          sourceCardId,
          skipProtectionCheck: true,
        }),
      )
    : cards;
  const contribution = getCountContribution(
    G,
    playerId,
    sourceCardId,
    matchingCards,
    condition.restrictions,
  );

  const virtualBonus =
    condition.targetField !== 'opponent'
      ? getVirtualZoneCountBonus(G, playerId, 'sidelined', condition.restrictions)
      : 0;
  return compare(
    matchingCards.length + contribution + virtualBonus,
    condition.operator,
    condition.value,
  );
};
