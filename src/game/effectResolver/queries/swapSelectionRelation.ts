import type { EffectAction, GameState } from '@core-types';
import { withActionFields } from './actionLike';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { matchesSelectionRelation } from './selectionRelation';
import { getLegalSwapPair } from './swap';
import type { TriggerContext } from '../types';

type SwapRelationAction = Extract<EffectAction, { type: 'swap' }>;
type SwapGroup = NonNullable<SwapRelationAction['targetGroups']>[number];

export function isSwapWithSelectionRelation(
  action: EffectAction,
): action is SwapRelationAction & {
  selectionRelation: NonNullable<SwapRelationAction['selectionRelation']>;
} {
  return action.type === 'swap' && !!action.selectionRelation;
}

function getGroupSelectionCount(group: SwapGroup): number {
  return group.count ?? 0;
}

/**
 * How many cards the swap selection ends with. A swap that ends with exactly
 * one chosen card swaps that card with the source, so the source is the
 * implicit partner.
 */
function getSwapSelectionTotal(action: SwapRelationAction): number {
  if (action.targetGroups?.length) {
    return action.targetGroups.reduce((total, group) => total + getGroupSelectionCount(group), 0);
  }
  return action.restrictions?.maxSelection ?? 1;
}

function usesImplicitSource(action: SwapRelationAction): boolean {
  return getSwapSelectionTotal(action) === 1;
}

function getGroupCandidates(
  G: GameState,
  action: SwapRelationAction,
  group: SwapGroup,
  playerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): string[] {
  const groupAction = withActionFields(action, {
    targetGroups: undefined,
    selectionRelation: undefined,
    chosenTargets: undefined,
    restrictions: group.restrictions,
  });
  return getValidTargetsForAction(G, groupAction, playerId, sourceCardId, context);
}

function isLegalRelationPair(
  G: GameState,
  action: SwapRelationAction,
  firstId: string,
  secondId: string,
  playerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): boolean {
  return (
    !!getLegalSwapPair(G, firstId, secondId, playerId, sourceCardId) &&
    matchesSelectionRelation(
      G,
      action.selectionRelation,
      [firstId, secondId],
      context?.turnPlayerId,
    )
  );
}

/** The completed selection swaps, either as two picks or as one pick plus the source. */
function isCompleteSwapSelection(
  G: GameState,
  action: SwapRelationAction,
  selection: string[],
  playerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): boolean {
  const pair =
    selection.length === 1 && usesImplicitSource(action) && sourceCardId
      ? [selection[0], sourceCardId]
      : selection;
  if (pair.length !== 2) return false;
  return isLegalRelationPair(G, action, pair[0], pair[1], playerId, sourceCardId, context);
}

function groupIndexForOffset(groups: SwapGroup[], offset: number): number {
  let start = 0;
  for (let index = 0; index < groups.length; index++) {
    start += getGroupSelectionCount(groups[index]);
    if (offset < start) return index;
  }
  return groups.length;
}

/**
 * Every complete selection that starts with `prefix`, fills each remaining
 * exact group, and swaps legally while satisfying the relation.
 */
function enumerateCompletions(
  G: GameState,
  action: SwapRelationAction,
  prefix: string[],
  playerId: string,
  sourceCardId: string,
  context: TriggerContext | undefined,
  candidates: string[],
): string[][] {
  const groups = action.targetGroups ?? [];
  const completions: string[][] = [];

  if (!groups.length) {
    const total = getSwapSelectionTotal(action);
    const pool = [...new Set([...candidates, ...prefix])];
    const fill = (selection: string[]) => {
      if (selection.length === total) {
        if (isCompleteSwapSelection(G, action, selection, playerId, sourceCardId, context)) {
          completions.push(selection);
        }
        return;
      }
      for (const id of pool) {
        if (!selection.includes(id)) fill([...selection, id]);
      }
    };
    if (prefix.length <= total) fill([...prefix]);
    return completions;
  }

  const groupCandidates = groups.map((group) =>
    getGroupCandidates(G, action, group, playerId, sourceCardId, context),
  );

  // The prefix must itself follow the group order.
  let offset = 0;
  for (const id of prefix) {
    const groupIndex = groupIndexForOffset(groups, offset);
    if (groupIndex >= groups.length || !groupCandidates[groupIndex].includes(id)) return [];
    offset++;
  }

  const extend = (selection: string[]) => {
    const groupIndex = groupIndexForOffset(groups, selection.length);
    if (groupIndex >= groups.length) {
      if (isCompleteSwapSelection(G, action, selection, playerId, sourceCardId, context)) {
        completions.push(selection);
      }
      return;
    }
    for (const id of groupCandidates[groupIndex]) {
      if (!selection.includes(id)) extend([...selection, id]);
    }
  };
  extend([...prefix]);
  return completions;
}

/**
 * Whether `candidate` can be picked next (after `prefix`) and still let the
 * swap selection complete with a legal pair that satisfies the relation.
 * With no prefix on a grouped swap, the candidate list is the union of all
 * groups, so the candidate may belong to any group that a completion uses.
 */
export function canCompleteSwapSelectionRelation(
  G: GameState,
  action: EffectAction,
  prefix: string[],
  candidate: string,
  playerId: string,
  sourceCardId: string,
  context: TriggerContext | undefined,
  candidates: string[],
): boolean {
  if (!isSwapWithSelectionRelation(action)) return true;
  if (prefix.includes(candidate)) return false;
  const completions = enumerateCompletions(
    G,
    action,
    prefix,
    playerId,
    sourceCardId,
    context,
    candidates,
  );
  if (prefix.length === 0 && action.targetGroups?.length) {
    return completions.some((selection) => selection.includes(candidate));
  }
  return completions.some((selection) => selection[prefix.length] === candidate);
}

/** Whether some complete selection fills every required group and satisfies the relation. */
export function hasCompleteSwapSelectionRelation(
  G: GameState,
  action: EffectAction,
  playerId: string,
  sourceCardId: string,
  context: TriggerContext | undefined,
  candidates: string[],
): boolean {
  if (!isSwapWithSelectionRelation(action)) return true;
  return (
    enumerateCompletions(G, action, [], playerId, sourceCardId, context, candidates).length > 0
  );
}
