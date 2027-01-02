import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { getRuleCardNames } from '../../utils/card-utils';
import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';
import {
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from '../queries/getEffectiveCardName';

export const removalCountHandler: ConditionHandler<ConditionBranch<'removalCount'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const field =
    condition.targetField === 'opponent'
      ? getOpponentField(G, playerId)
      : getPlayerField(G, playerId);
  const cards = condition.restrictions
    ? field.removal.filter((card) =>
        matchesRestrictions(card, condition.restrictions, {
          G,
          playerId,
          sourceCardId,
          skipProtectionCheck: true,
        }),
      )
    : field.removal;
  const count =
    condition.distinctBy === 'name'
      ? new Set(
          cards.flatMap((card) => [
            ...getRuleCardNames(
              resolveCardDefinition(card),
              getEffectiveCardName(G, card, playerId),
            ),
            ...getActiveConditionalAliasNames(G, card, playerId),
          ]),
        ).size
      : cards.length;
  return compare(count, condition.operator, condition.value);
};
