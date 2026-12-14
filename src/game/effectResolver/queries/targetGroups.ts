import { CardInstance, GameState } from '@core-types';
import { GroupedTargetAction } from './actionLike';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { matchesRestrictions } from './matchesRestrictions';
import { TriggerContext } from '../types';
import { applyGroupedBpRangeModifiers } from '../bpRangeModifiers';

type TargetGroup = NonNullable<GroupedTargetAction['targetGroups']>[number];

export function isRangeTargetGroup(
  group: TargetGroup,
): group is Extract<TargetGroup, { maxCount: number }> {
  return 'maxCount' in group;
}

export function hasRangeTargetGroups(action: GroupedTargetAction): boolean {
  return !!action.targetGroups?.some(isRangeTargetGroup);
}

export function getTargetGroupMaxSelectionCount(action: GroupedTargetAction): number | undefined {
  if (!action.targetGroups?.length) return undefined;
  return action.targetGroups.reduce((total, group) => total + getGroupMax(group), 0);
}

export function isRangeTargetGroupSelectionValid(
  G: GameState,
  action: GroupedTargetAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
  context?: TriggerContext,
  mode: 'partial' | 'complete' = 'complete',
): boolean {
  return assignRangeTargetGroups(G, action, sourceCardId, playerId, targetIds, mode) !== undefined;
}

/** Exact groups take targets in order. Flexible groups use the same assignment as validation. */
export function assignedTargetGroups(
  G: GameState,
  action: GroupedTargetAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
) {
  if (hasRangeTargetGroups(action))
    return assignRangeTargetGroups(G, action, sourceCardId, playerId, targetIds);
  const assignment: TargetGroup[] = [];
  for (const group of action.targetGroups ?? []) {
    const end = Math.min(targetIds.length, assignment.length + getGroupMax(group));
    while (assignment.length < end) assignment.push(group);
  }
  return assignment;
}

function assignRangeTargetGroups(
  G: GameState,
  action: GroupedTargetAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
  mode: 'partial' | 'complete' = 'complete',
): TargetGroup[] | undefined {
  const groups = action.targetGroups;
  if (!groups?.length) return [];
  if (new Set(targetIds).size !== targetIds.length) return;
  const assignment: TargetGroup[] = [];

  const cards = targetIds.map((id) => findCardById(G, id));
  if (cards.some((card) => !card)) return;

  const counts = groups.map(() => 0);
  const orderedCards = cards as CardInstance[];

  const assign = (targetIndex: number): boolean => {
    if (targetIndex >= orderedCards.length) {
      return (
        mode === 'partial' ||
        groups.every((group, groupIndex) => counts[groupIndex] >= getGroupMin(group))
      );
    }

    const card = orderedCards[targetIndex];
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      const group = groups[groupIndex];
      if (counts[groupIndex] >= getGroupMax(group)) continue;
      if (!matchesTargetGroup(G, card, group, action, sourceCardId, playerId, targetIds)) continue;

      counts[groupIndex]++;
      if (assign(targetIndex + 1)) {
        assignment[targetIndex] = group;
        return true;
      }
      counts[groupIndex]--;
    }

    return false;
  };

  return assign(0) ? assignment : undefined;
}

export function matchesAnyRangeTargetGroupWithCapacity(
  G: GameState,
  action: GroupedTargetAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
  targetId: string,
  context?: TriggerContext,
): boolean {
  if (targetIds.includes(targetId)) return true;
  return isRangeTargetGroupSelectionValid(
    G,
    action,
    sourceCardId,
    playerId,
    [...targetIds, targetId],
    context,
    'partial',
  );
}

function getGroupMin(group: TargetGroup): number {
  if (!isRangeTargetGroup(group)) return group.count ?? 0;
  return group.minCount ?? 0;
}

function getGroupMax(group: TargetGroup): number {
  if (!isRangeTargetGroup(group)) return group.count ?? 0;
  return group.maxCount;
}

function matchesTargetGroup(
  G: GameState,
  card: CardInstance,
  group: TargetGroup,
  action: GroupedTargetAction,
  sourceCardId: string,
  playerId: string,
  chosenTargets: string[],
): boolean {
  if (!matchesTargetGroupZone(G, card, group)) return false;
  const restrictions = group.restrictions
    ? applyGroupedBpRangeModifiers(G, group.restrictions, playerId, sourceCardId, card)
    : undefined;
  return matchesRestrictions(card, restrictions, {
    G,
    sourceCardId,
    playerId,
    chosenTargets,
  });
}

function matchesTargetGroupZone(G: GameState, card: CardInstance, group: TargetGroup): boolean {
  const zones = group.restrictions?.zones;
  if (!zones?.length) return true;

  const container = findCardContainer(G, card.gameCardId);
  return !!container && zones.some((zone) => zone === container.zone);
}
