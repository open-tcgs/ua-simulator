import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { ConditionBranch, ConditionHandler } from './types';
import { compare } from '../compare';
import { Field } from '@core-types';
import { isResting } from '../../selectors/cardRuntime';

export const fieldComparisonHandler: ConditionHandler<ConditionBranch<'fieldComparison'>> = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  const field = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);

  const filter = condition.restrictions;
  if (filter) {
    if (condition.value !== 'frontLine') return false;
    const matching = (side: Field) =>
      side.frontLine.filter(
        (card) => resolveCardDefinition(card).type === filter.type && isResting(card) === filter.isResting,
      ).length;
    return compare(matching(field), condition.operator, matching(opponentField));
  }

  const property = condition.value as keyof Field;
  if (!property) return false;

  const val1 = field[property];
  const val2 = opponentField[property];

  const getVal = (v: unknown): number => {
    if (Array.isArray(v)) return v.length;
    if (typeof v === 'number') return v;
    return 0;
  };

  return compare(getVal(val1), condition.operator, getVal(val2));
};
