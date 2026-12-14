import { GameState } from '@core-types';
import { TriggerContext } from '../types';
import { ConditionBranch, ConditionHandler } from './types';
import { checkCondition } from '../queries/checkCondition';

type AnyOfCondition = ConditionBranch<'anyOf'>;

/**
 * Passes if at least one of the nested sub-conditions evaluates to true.
 * Analogous to `anyOf` in CardRestrictions but for the ability-condition layer.
 *
 * Example card data:
 *   { "type": "anyOf", "conditions": [
 *       { "type": "sidelineCount", "operator": ">=", "value": 4, "restrictions": { "type": "character", "bpMin": 4000 } },
 *       { "type": "sidelineCount", "operator": ">=", "value": 4, "restrictions": { "type": "event" } }
 *   ]}
 */
export const anyOfHandler: ConditionHandler<AnyOfCondition> = (
  G: GameState,
  condition: AnyOfCondition,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean => {
  if (!condition.conditions || condition.conditions.length === 0) return false;
  return condition.conditions.some((sub) =>
    checkCondition(G, sub, sourceCardId, playerId, context),
  );
};
