import { CardCondition, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { evaluateConditions } from '../conditions/evaluateConditions';

type ConditionCarrier = {
  conditions?: readonly CardCondition[];
};

export function conditionsMet(
  G: GameState,
  item: ConditionCarrier,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  return evaluateConditions(G, item.conditions, sourceCardId, playerId, context);
}

export function hasConditionType(item: ConditionCarrier, type: CardCondition['type']): boolean {
  const conditions = item.conditions;
  if (!conditions || conditions.length === 0) return false;

  for (let i = 0; i < conditions.length; i += 1) {
    if (conditions[i].type === type) {
      return true;
    }
  }
  return false;
}
