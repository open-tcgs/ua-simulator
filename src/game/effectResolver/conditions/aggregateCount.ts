import { compare } from '../compare';
import { resolveAggregateCountSources } from '../queries/resolveAggregateCountSources';
import { ConditionBranch, ConditionHandler } from './types';

export const aggregateCountHandler: ConditionHandler<ConditionBranch<'aggregateCount'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const count = resolveAggregateCountSources(G, playerId, condition.sources, sourceCardId);
  return compare(count, condition.operator, condition.value);
};
