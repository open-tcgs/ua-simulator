import { DynamicCount, GameState } from '@core-types';
import { conditionsMet } from './conditions';
import { resolveDynamicCount } from './resolveDynamicCount';
import { AbilityAction } from './actionLike';

function resolveCountValue(
  G: GameState,
  playerId: string,
  value: unknown,
  sourceCardId: string,
): number | 'all' | undefined {
  if (typeof value === 'number' || value === 'all') {
    return value;
  }
  if (value && typeof value === 'object') {
    return resolveDynamicCount(G, playerId, value as DynamicCount, sourceCardId);
  }
  return undefined;
}

function getBaseCount(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
): number | 'all' | undefined {
  if ('dynamicCount' in action && action.dynamicCount) {
    return resolveDynamicCount(G, playerId, action.dynamicCount, sourceCardId);
  }
  if ('count' in action) {
    return resolveCountValue(G, playerId, action.count, sourceCardId);
  }
  return undefined;
}

function resolveConditionalCount(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
  currentCount: number | 'all' | undefined,
): number | 'all' | undefined {
  if (!('conditionalCount' in action) || !action.conditionalCount) {
    return currentCount;
  }

  let count = currentCount;
  for (const entry of action.conditionalCount) {
    if (conditionsMet(G, entry, sourceCardId, playerId)) {
      count = resolveCountValue(G, playerId, entry.count, sourceCardId);
    }
  }
  return count;
}

/**
 * Calculates the final count for an action, considering base count and conditional overrides.
 * Default is action.count ?? 1.
 */
export function getEffectiveCount(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
): number | 'all' | undefined {
  const baseCount = getBaseCount(G, action, sourceCardId, playerId);
  return resolveConditionalCount(G, action, sourceCardId, playerId, baseCount);
}
