import { compare } from '../compare';
import { ConditionBranch, ConditionHandler } from './types';

export const accumulatedValueCheckHandler: ConditionHandler<
  ConditionBranch<'accumulatedValueCheck'>
> = (_G, condition, _sourceCardId, _playerId, context) => {
  const value = context?.accumulatedValues?.[condition.property] ?? 0;
  return compare(value, condition.operator, condition.value);
};
