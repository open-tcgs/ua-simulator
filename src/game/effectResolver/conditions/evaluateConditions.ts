import { CardCondition, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { checkCondition } from '../queries/checkCondition';

/**
 * Evaluates a collection of canonical card conditions against the current game state.
 * Returns true if all conditions are satisfied, or if no conditions are defined.
 */
export function evaluateConditions(
  G: GameState,
  conditions: readonly CardCondition[] | undefined,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  if (!conditions || conditions.length === 0) return true;

  for (let i = 0; i < conditions.length; i += 1) {
    if (!checkCondition(G, conditions[i], sourceCardId, playerId, context)) {
      return false;
    }
  }
  return true;
}
