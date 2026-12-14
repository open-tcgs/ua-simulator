import { CardCondition, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { logger } from '@engine/utils';
import { CONDITION_REGISTRY } from '../conditions';
import type { ConditionHandler } from '../conditions/types';

/**
 * Evaluates a canonical `CardCondition` against the current game state.
 * Callers are expected to pass registry/boundary-validated `CardCondition` payloads.
 */
export function checkCondition(
  G: GameState,
  condition: CardCondition | undefined,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  if (!condition) return true;

  // TypeScript cannot correlate `CONDITION_REGISTRY[condition.type]` with `condition`
  // across the full discriminated union without an isolated dispatch-boundary assertion.
  const handler = CONDITION_REGISTRY[condition.type] as ConditionHandler | undefined;
  if (!handler) {
    logger.warn(`Unknown condition type: ${condition.type}`);
    return true;
  }

  const result = handler(G, condition, sourceCardId, playerId, context);
  logger.debug(
    `[CONDITION] ${condition.type}: ${result ? 'PASSED' : 'FAILED'} (source: ${sourceCardId})`,
  );
  return result;
}
