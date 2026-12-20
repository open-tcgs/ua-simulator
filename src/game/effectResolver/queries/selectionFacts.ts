import type { AbilityCost, EffectAction, GameState } from '@core-types';
import { getEffectiveCount } from './getEffectiveCount';
import { getSelectionCountForCost } from './costTargetSelection';
import { getUnderMoveSelectionBounds, isUnderMoveChoice } from './resolveUnderMoveTargets';
import { getDamageLifeSelectionCount } from './damageLifeSelection';

type ActiveResolution = NonNullable<GameState['activeResolution']>;

export interface SelectionFacts {
  phase: 'cost' | 'effect';
  purpose: 'handCost' | 'friendlyFieldCost' | 'target';
  minSelection: number;
  maxSelection: number;
  allowedSelectionCounts?: number[];
}

function getInteractiveCost(resolution: ActiveResolution): AbilityCost | undefined {
  return resolution.unpaidTaxes?.[0]?.tax.cost ?? resolution.ability?.cost;
}

// eslint-disable-next-line complexity -- each cost form has one authoritative scalar bound.
function deriveCostFacts(G: GameState, resolution: ActiveResolution): SelectionFacts | null {
  const cost = getInteractiveCost(resolution);
  if (!cost || (!resolution.isPayingCost && !resolution.unpaidTaxes?.length)) return null;
  if (cost.removeFromSidelineToRemoval === true) return null;

  const handCost = !!(cost.placeFromHandToSideline || cost.discardRestrictions);
  const friendlyFieldCost = !!(cost.restTarget || cost.returnToHand || cost.sidelineTarget);
  const sidelineRemovalCost = typeof cost.removeFromSidelineToRemoval === 'object';
  const detachCost = !!cost.detachFromUnder;
  if (
    Number(handCost) +
      Number(friendlyFieldCost) +
      Number(sidelineRemovalCost) +
      Number(detachCost) !==
    1
  ) {
    return null;
  }

  const count = getSelectionCountForCost(cost, resolution, G);

  if (!Number.isInteger(count) || count < 1) return null;
  return {
    phase: 'cost',
    purpose: handCost ? 'handCost' : friendlyFieldCost ? 'friendlyFieldCost' : 'target',
    minSelection: count,
    maxSelection: count,
  };
}

// eslint-disable-next-line complexity, max-lines-per-function -- effect target schemas share one scalar projection.
function deriveActionFacts(
  G: GameState,
  resolution: ActiveResolution,
  action: EffectAction | undefined,
): SelectionFacts | null {
  if (action?.type === 'dealDamage') {
    const count = getDamageLifeSelectionCount(G, action, resolution.playerId ?? '0');
    return { phase: 'effect', purpose: 'target', minSelection: count, maxSelection: count };
  }
  if (!action || !('target' in action)) return null;
  if (
    action.target !== 'choice' &&
    action.target !== 'opponentChoice' &&
    action.target !== 'opponentDecision'
  )
    return null;

  if (isUnderMoveChoice(action)) {
    const bounds = getUnderMoveSelectionBounds(
      G,
      action,
      {
        sourceCardId: resolution.sourceCardId ?? '',
        playerId: resolution.playerId ?? '0',
        context: resolution.context,
        ability: resolution.ability,
      },
      resolution.validTargets?.length ?? 0,
    );
    return bounds ? { phase: 'effect', purpose: 'target', ...bounds } : null;
  }

  const restrictions = 'restrictions' in action ? action.restrictions : undefined;
  const targetGroups = 'targetGroups' in action ? action.targetGroups : undefined;
  if (targetGroups?.length) {
    const minSelection = targetGroups.reduce(
      (total, group) => total + ('maxCount' in group ? (group.minCount ?? 0) : (group.count ?? 1)),
      0,
    );
    const maxSelection = targetGroups.reduce(
      (total, group) => total + ('maxCount' in group ? group.maxCount : (group.count ?? 1)),
      0,
    );
    return { phase: 'effect', purpose: 'target', minSelection, maxSelection };
  }

  const effectiveCount = getEffectiveCount(
    G,
    action,
    resolution.sourceCardId ?? '',
    resolution.playerId ?? '0',
  );
  const actionCount = typeof effectiveCount === 'number' ? effectiveCount : undefined;
  const explicitMin =
    restrictions?.minSelection ?? ('minSelection' in action ? action.minSelection : undefined);
  const explicitMax =
    restrictions?.maxSelection ?? ('maxSelection' in action ? action.maxSelection : undefined);
  const allowedSelectionCounts = restrictions?.allowedSelectionCounts;
  const maxSelection = explicitMax ?? actionCount ?? 1;
  if (!Number.isInteger(maxSelection) || maxSelection < 1) return null;

  const isSpecialTrigger =
    resolution.ability?.timing === 'onTrigger' && resolution.ability?.triggerType === 'special';
  const minSelection =
    explicitMin ??
    (isSpecialTrigger
      ? 1
      : action.type === 'sideline' && restrictions?.zones?.includes('hand') && actionCount === 1
        ? 1
        : 0);
  const normalizedMin = allowedSelectionCounts?.length
    ? Math.min(...allowedSelectionCounts)
    : minSelection;
  const normalizedMax = allowedSelectionCounts?.length
    ? Math.max(...allowedSelectionCounts)
    : maxSelection;
  if (!Number.isInteger(normalizedMin) || normalizedMin < 0 || normalizedMin > normalizedMax)
    return null;

  return {
    phase: 'effect',
    purpose: 'target',
    minSelection: normalizedMin,
    maxSelection: normalizedMax,
    ...(allowedSelectionCounts?.length
      ? { allowedSelectionCounts: [...allowedSelectionCounts] }
      : {}),
  };
}

/** Shared scalar facts for UI and bot resolution projections. No target identities leave this query. */
export function deriveSelectionFacts(
  G: GameState,
  resolution: ActiveResolution | undefined,
  action: EffectAction | undefined,
): SelectionFacts | null {
  if (!resolution) return null;
  if (resolution.isPayingCost || resolution.unpaidTaxes?.length) {
    return deriveCostFacts(G, resolution);
  }
  return deriveActionFacts(G, resolution, action);
}
