import { ConditionBranch, ConditionHandler } from './types';

export const zoneChangeCauseHandler: ConditionHandler<ConditionBranch<'zoneChangeCause'>> = (
  _G,
  condition,
  _sourceCardId,
  _playerId,
  context,
) => {
  const actual = context?.zoneChangeCause;

  if (!actual) return false;

  const matches = (
    expected: Extract<typeof condition.value, { category?: string; kind?: string }>,
  ) => {
    if (expected.category && expected.category !== actual.category) return false;
    if (expected.kind && expected.kind !== actual.kind) return false;
    return true;
  };

  if ('anyOf' in condition.value) {
    return condition.value.anyOf.some(matches);
  }

  return matches(condition.value);
};
