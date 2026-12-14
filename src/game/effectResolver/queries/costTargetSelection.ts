import type { AbilityCost, GameState } from '@core-types';
import { resolveDynamicCount } from './resolveDynamicCount';
import { getRestTargetSelectionCount, hasRestTargetGroups } from './restTargetCost';
import { getTargetedCostSelectionCount } from './targetedCost';

/**
 * Returns the maximum number of distinct cards accepted by an interactive
 * ability cost. Keep this beside the cost queries so input validation and
 * legal-action enumeration share the same target limit.
 */
export function getCostTargetSelectionCount(
  active: NonNullable<GameState['activeResolution']>,
  G: GameState,
): number {
  const cost = active.unpaidTaxes?.[0]?.tax.cost ?? active.ability?.cost;
  return getSelectionCountForCost(cost, active, G);
}

/** The same count query also covers an interactive tax cost. */
// eslint-disable-next-line complexity -- cost schema alternatives share one authoritative limit.
export function getSelectionCountForCost(
  cost: AbilityCost | undefined,
  active: NonNullable<GameState['activeResolution']>,
  G: GameState,
): number {
  if (!cost) return 1;
  if (cost.restTarget && hasRestTargetGroups(cost)) {
    return getRestTargetSelectionCount(cost);
  }

  if (cost.dynamicSidelineCount) {
    return Math.max(
      0,
      resolveDynamicCount(
        G,
        active.playerId || '0',
        cost.dynamicSidelineCount,
        active.sourceCardId || '',
      ),
    );
  }

  return (
    getTargetedCostSelectionCount(cost) ?? cost.sidelineCount ?? cost.detachFromUnder?.count ?? 1
  );
}
