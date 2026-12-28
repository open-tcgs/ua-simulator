import type { CardAbility, EffectAction, GameState } from '@core-types';
import { withActionFields } from './actionLike';
import { getEffectiveCount } from './getEffectiveCount';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { matchesSelectionRelation } from './selectionRelation';
import { getLegalSwapPair } from './swap';
import { getTargetSelectionMinimum } from './targetSelectionMinimum';
import {
  canAffordTargetingTaxes,
  getTargetingTaxesForTargets,
  isTaxChoiceAction,
} from './targetingTaxes';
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

function getResolvingAbility(G: GameState): CardAbility | undefined {
  return G.activeResolution?.ability ?? G.pendingAbilities[0]?.ability;
}

/** Mirrors confirmation's selection-count check for an ungrouped swap. */
function isUngroupedSelectionCountValid(G: GameState, action: SwapRelationAction, count: number) {
  const restrictions = action.restrictions;
  if (restrictions?.allowedSelectionCounts) {
    return restrictions.allowedSelectionCounts.includes(count);
  }
  const ability = getResolvingAbility(G);
  if (count < getTargetSelectionMinimum(action, ability)) return false;
  const explicitMax = restrictions?.maxSelection;
  if (explicitMax !== undefined) return count <= explicitMax;
  if (ability?.timing === 'onTrigger' && ability.triggerType === 'special') return count <= 1;
  const effectiveCount = getEffectiveCount(
    G,
    action,
    G.activeResolution?.sourceCardId ?? '',
    G.activeResolution?.playerId ?? '0',
  );
  return count <= (typeof effectiveCount === 'number' ? effectiveCount : Infinity);
}

/**
 * Selection sizes a swap can finish with and still execute. A swap executes
 * only on a pair: two picks, or one pick swapped with the implicit source.
 * Grouped swaps finish with the exact total of their required group counts.
 */
function getPermittedSwapCompletionSizes(G: GameState, action: SwapRelationAction): number[] {
  if (action.targetGroups?.length) {
    const total = action.targetGroups.reduce(
      (sum, group) => sum + getGroupSelectionCount(group),
      0,
    );
    return total === 1 || total === 2 ? [total] : [];
  }
  return [1, 2].filter((count) => isUngroupedSelectionCountValid(G, action, count));
}

/** Ungrouped candidates given the picks already made (for example `uniqueProperty`). */
function getUngroupedCandidates(
  G: GameState,
  action: SwapRelationAction,
  playerId: string,
  sourceCardId: string,
  context: TriggerContext | undefined,
  chosenTargets: string[],
): string[] {
  const ungroupedAction = withActionFields(action, {
    selectionRelation: undefined,
    chosenTargets,
  });
  return getValidTargetsForAction(G, ungroupedAction, playerId, sourceCardId, context);
}

function getGroupCandidates(
  G: GameState,
  action: SwapRelationAction,
  group: SwapGroup,
  playerId: string,
  sourceCardId: string,
  context: TriggerContext | undefined,
  chosenTargets: string[],
): string[] {
  const groupAction = withActionFields(action, {
    targetGroups: undefined,
    selectionRelation: undefined,
    chosenTargets,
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

/** Whether the combined targeting taxes of a complete selection are affordable. */
function canAffordSelectionTaxes(
  G: GameState,
  action: SwapRelationAction,
  selection: string[],
  playerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): boolean {
  if (!isTaxChoiceAction(action)) return true;
  const active = G.activeResolution;
  const paidTaxCardIds =
    active?.sourceCardId === sourceCardId && active.playerId === playerId
      ? active.paidTaxCardIds
      : undefined;
  const taxContext = { playerId, sourceCardId, context, action };
  return canAffordTargetingTaxes(
    G,
    getTargetingTaxesForTargets(G, selection, taxContext, paidTaxCardIds),
    taxContext,
  );
}

/** The completed selection swaps, either as two picks or as one pick plus the source. */
function isCompleteSwapSelection(
  G: GameState,
  action: SwapRelationAction,
  selection: string[],
  permittedSizes: number[],
  playerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): boolean {
  if (!permittedSizes.includes(selection.length)) return false;
  if (!canAffordSelectionTaxes(G, action, selection, playerId, sourceCardId, context)) return false;
  const pair =
    selection.length === 1 && sourceCardId ? [selection[0], sourceCardId] : selection;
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
  const permittedSizes = getPermittedSwapCompletionSizes(G, action);
  if (!permittedSizes.length) return [];
  const maxSize = Math.max(...permittedSizes);
  if (prefix.length > maxSize) return [];
  const completions: string[][] = [];
  const isComplete = (selection: string[]) =>
    isCompleteSwapSelection(G, action, selection, permittedSizes, playerId, sourceCardId, context);

  if (!groups.length) {
    // Each pick is checked against the picks made before it, so restrictions
    // such as `uniqueProperty` apply to every prefix, including the given one.
    for (let index = 0; index < prefix.length; index++) {
      const prefixCandidates = getUngroupedCandidates(
        G,
        action,
        playerId,
        sourceCardId,
        context,
        prefix.slice(0, index),
      );
      if (!prefixCandidates.includes(prefix[index])) return [];
    }
    const pool = new Set([...candidates, ...prefix]);
    const fill = (selection: string[]) => {
      if (isComplete(selection)) completions.push(selection);
      if (selection.length >= maxSize) return;
      const nextCandidates = getUngroupedCandidates(
        G,
        action,
        playerId,
        sourceCardId,
        context,
        selection,
      );
      for (const id of nextCandidates) {
        if (pool.has(id) && !selection.includes(id)) fill([...selection, id]);
      }
    };
    fill([...prefix]);
    return completions;
  }

  // The prefix must itself follow the group order, with each group checked
  // against the picks made before it (for example `uniqueProperty`).
  let offset = 0;
  for (const id of prefix) {
    const groupIndex = groupIndexForOffset(groups, offset);
    if (groupIndex >= groups.length) return [];
    const groupCandidates = getGroupCandidates(
      G,
      action,
      groups[groupIndex],
      playerId,
      sourceCardId,
      context,
      prefix.slice(0, offset),
    );
    if (!groupCandidates.includes(id)) return [];
    offset++;
  }

  const extend = (selection: string[]) => {
    const groupIndex = groupIndexForOffset(groups, selection.length);
    if (groupIndex >= groups.length) {
      if (isComplete(selection)) completions.push(selection);
      return;
    }
    if (selection.length >= maxSize) return;
    const groupCandidates = getGroupCandidates(
      G,
      action,
      groups[groupIndex],
      playerId,
      sourceCardId,
      context,
      selection,
    );
    for (const id of groupCandidates) {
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
