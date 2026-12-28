import { GameState, EffectAction } from '@core-types';
import { getEffectiveCount, getTargetGroupMaxSelectionCount } from '../../../queries';

import { getScaledSelectionLimit } from '../../../queries/getScaledSelectionLimit';
import { hasActionField } from '../../../queries/actionLike';
import { isInteractiveAction } from '../../interactiveActions';
import { getDamageLifeSelectionCount } from '../../../queries/damageLifeSelection';
import {
  getUnderMoveSelectionBounds,
  isUnderMoveChoice,
} from '../../../queries/resolveUnderMoveTargets';

function resolveActionEffectiveCount(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
): number | 'all' | undefined {
  const scaled = getScaledSelectionLimit(
    G,
    action,
    sourceCardId,
    playerId,
    G.activeResolution?.ability,
  );
  if (scaled !== undefined) return scaled;
  if ('count' in action || ('conditionalCount' in action && action.conditionalCount?.length)) {
    return getEffectiveCount(G, action, sourceCardId, playerId);
  }

  return undefined;
}

function getTargetGroupsMaxSelection(action: EffectAction): number | undefined {
  if (
    hasActionField(action, 'target') &&
    hasActionField(action, 'targetGroups') &&
    action.targetGroups?.length
  ) {
    return getTargetGroupMaxSelectionCount(action);
  }

  return undefined;
}

function getActionMaxSelection(action: EffectAction): number | undefined {
  if (hasActionField(action, 'maxSelection') && action.maxSelection !== undefined) {
    return action.maxSelection;
  }
  if (hasActionField(action, 'restrictions') && action.restrictions?.maxSelection !== undefined) {
    return action.restrictions.maxSelection;
  }
  return undefined;
}

function getActionMinSelection(action: EffectAction): number | undefined {
  if (hasActionField(action, 'restrictions') && action.restrictions?.minSelection !== undefined) {
    return action.restrictions.minSelection;
  }
  if (hasActionField(action, 'minSelection') && action.minSelection !== undefined) {
    return action.minSelection;
  }
  return undefined;
}

function getFallbackSelectionLimit(action: EffectAction): number | undefined {
  const maxSelection = getActionMaxSelection(action);
  if (maxSelection !== undefined) {
    return maxSelection;
  }

  const minSelection = getActionMinSelection(action);
  if (minSelection !== undefined && minSelection > 1) {
    return Infinity;
  }

  return undefined;
}

export function getMaxSelectionCount(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
): number | undefined {
  if (action.type === 'dealDamage') return getDamageLifeSelectionCount(G, action, playerId);
  if (action.type === 'moveGroupedCards') {
    return getMoveGroupedCardsMaxSelectionCount(action);
  }

  if (isUnderMoveChoice(action)) {
    return getAttachmentSelectionLimit(G, action, sourceCardId, playerId);
  }
  const effectiveCount = resolveActionEffectiveCount(G, action, sourceCardId, playerId);
  if (effectiveCount === 'all') {
    return Infinity;
  }

  const targetGroupLimit = getTargetGroupsMaxSelection(action);
  if (targetGroupLimit !== undefined) {
    return targetGroupLimit;
  }

  const baseLimit = effectiveCount ?? getFallbackSelectionLimit(action);
  if (baseLimit !== undefined) {
    return baseLimit;
  }

  // A swap with a selection relation can finish with any permitted allowed
  // count, so picks must be able to reach the largest one instead of
  // replacing the first pick at the interactive default of one.
  const allowedCounts =
    action.type === 'swap' && action.selectionRelation
      ? action.restrictions?.allowedSelectionCounts
      : undefined;
  if (allowedCounts?.length && getActionMaxSelection(action) === undefined) {
    return Math.max(...allowedCounts);
  }

  if (isInteractiveAction(action)) {
    return 1;
  }

  return undefined;
}

function getAttachmentSelectionLimit(
  G: GameState,
  action: Parameters<typeof getUnderMoveSelectionBounds>[1],
  sourceCardId: string,
  playerId: string,
): number {
  const { ability, context, validTargets } = G.activeResolution ?? {};
  return (
    getUnderMoveSelectionBounds(
      G,
      action,
      { sourceCardId, playerId, context, ability },
      validTargets?.length ?? Infinity,
    )?.maxSelection ?? 0
  );
}

function getMoveGroupedCardsMaxSelectionCount(
  action: Extract<EffectAction, { type: 'moveGroupedCards' }>,
): number {
  if (action.maxPerGroup !== undefined) {
    return action.maxPerGroup * action.groups.length;
  }

  return Infinity;
}
