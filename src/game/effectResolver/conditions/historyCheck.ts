import { ConditionBranch, ConditionHandler } from './types';
import { HISTORY_CHECK_REGISTRY } from './historyCheck/registry';
import type { HistoryCheckValue } from '../../../types/rules/conditions/history/historyCheck';

export const historyCheckHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const value = condition.value as HistoryCheckValue;
  const handler = HISTORY_CHECK_REGISTRY[value];

  if (!handler) {
    return false;
  }

  return handler(G, condition, sourceCardId, playerId, context);
};
