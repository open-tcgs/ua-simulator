import { settleTargetedLifeTriggerActivation } from '../triggerAbility/lifeTriggerActivationHistory';
import { EffectAction, GameState, Stage } from '@core-types';
import { executeActions } from '../../execute';
import { ResolutionResult, TriggerContext } from '../../types';
import type { ConfirmAbilityTargetsResult } from './types';
import { logger } from '@engine/utils';
import {
  getValidTargetsForAction,
  getEffectiveCount,
  isMoveGroupedCardsSelectionValid,
  matchesSelectionRelation,
} from '../../queries';
import { hasRangeTargetGroups, isRangeTargetGroupSelectionValid } from '../../queries/targetGroups';
import { canPlaySelectedCardsInEmptySlots } from '../../queries/emptySlotPlay';
import { isWithinFieldSelectionStatSum } from '../../queries/fieldSelectionStatSum';
import { isInteractiveAction } from '../interactiveActions';
import { getScaledSelectionLimit } from '../../queries/getScaledSelectionLimit';
import { getTargetSelectionMinimum } from '../../queries/targetSelectionMinimum';
import { isPlaceUnderDestinationSelectionValid } from '../../queries/getValidPlaceUnderTargetIds';
import {
  ActionWithField,
  GroupedTargetAction,
  hasActionField,
  TargetAction,
  withActionFields,
} from '../../queries/actionLike';
import { revalidateSwitchStateTargets } from './revalidateConfirmedTargets';
import { isCancellableEnergySelection } from '../../queries/cancellableEnergySelection';
import { markAbilityUsed } from '../../mutators/markAbilityUsed';
import { isCancellableAttackSwap } from '../../queries/swap';
import { defersOptionalTargetLimit } from '../../queries/optionalTargetLimit';
import { recordActivateMainHistoryIfRequired } from '../pendingAbility/phases/checkPreamble';
import { areUnderMoveTargetsValid, isUnderMoveChoice } from '../../queries/resolveUnderMoveTargets';
import { canConfirmSimultaneousLineMove } from '../../../movement/lineMovementBatch';
import { isOptionalAttackTargetForLineMove } from '../../queries/optionalAttackTargetForLineMove';
import { optionalRaidAttachmentUse } from '../pendingAbility/optionalRaidAttachmentUse';
import { filterSavedLineMoveChoices } from '../../queries/lineMove';
import { clearResolvedFieldEffects } from '../../resolvedFieldEffects';
import { isDamageLifeSelectionValid } from '../../queries/damageLifeSelection';

type ActionStepResult = ReturnType<typeof handleActionResult>;
type SelectionRelationAction = ActionWithField<'selectionRelation', TargetAction>;
const ACTION_TYPES_WITH_CONFIRMED_TARGETS = new Set<EffectAction['type']>([
  'moveToZone',
  'lineMove',
  'moveGroupedCards',
  'gainAbility',
  'placeUnder',
  'playCard',
  'raid',
  'reveal',
  'forceBlockPair',
  'searchZone',
]);

export function executeActionStep(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  if (!canExecuteActionStep(G, pending)) return { status: 'INVALID' };
  return executeCommittedActionStep(G, pending);
}

/** Resume a validated selection without reopening targeting after the chooser paid. */
export function executeCommittedActionStep(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): ConfirmAbilityTargetsResult {
  if (!G.activeResolution) return { status: 'INVALID' };
  const targets = G.activeResolution.targets || [];
  const actionIndex = G.activeResolution.actionIndex || 0;
  const actionToResolve = { ...pending.ability.actions[actionIndex] };

  settleTargetedLifeTriggerActivation(G, pending, actionIndex, targets.length > 0);
  commitTargetedActivation(G, pending, actionIndex, targets.length > 0);

  const previousTargets = G.activeResolution.targetHistory?.at(-1);
  const handledResult = executeConfirmedAction(
    G,
    pending,
    actionToResolve,
    targets,
    previousTargets,
  );
  if (handledResult.status !== 'CONTINUE') return handledResult;
  consumeTargetReplacementEffect(G, actionToResolve);

  if (actionToResolve.type === 'moveGroupedCards') {
    return executeNonInteractiveTail(G, pending, handledResult.initialCount, previousTargets);
  }

  return handledResult;
}

/** Read-only confirmation predicate shared by non-UI callers. */
export function canExecuteActionStep(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): boolean {
  if (!G.activeResolution) return false;
  const actionIndex = G.activeResolution.actionIndex || 0;
  const actionToResolve = pending.ability.actions[actionIndex];
  return (
    !!actionToResolve &&
    revalidateSwitchStateTargets(G, pending, G.activeResolution.targets ?? []) &&
    validateActionTargets(G, pending, actionToResolve, G.activeResolution.targets || [])
  );
}

export type ConfirmableTargetSelectionQuery = {
  selections: string[][];
  overflow: boolean;
  unsupported: boolean;
  orderSensitive: boolean;
};

/**
 * Enumerate final target sets with the exact same predicate used immediately
 * before the resolver executes a confirmed action. Callers provide the
 * already-authoritative candidate IDs; this query owns count, legacy hand
 * selection, allowed-count, target-group, and selection-relation semantics.
 */
// eslint-disable-next-line complexity, max-lines-per-function -- bounded target-set enumeration mirrors resolver validation.
export function enumerateConfirmableTargetSelections(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  candidateIds: readonly string[],
  limit: number,
): ConfirmableTargetSelectionQuery {
  if (!G.activeResolution || !pending.ability.actions[G.activeResolution.actionIndex ?? 0]) {
    return { selections: [], overflow: false, unsupported: true, orderSensitive: false };
  }
  if (!Number.isSafeInteger(limit) || limit < 1) {
    return { selections: [], overflow: false, unsupported: true, orderSensitive: false };
  }

  const ids = [...new Set(candidateIds)];
  const action = pending.ability.actions[G.activeResolution.actionIndex ?? 0];
  const selections: string[][] = [];
  const seen = new Set<string>();
  const orderSensitive =
    (action.type !== 'swap' &&
      hasActionField(action, 'selectionRelation') &&
      action.selectionRelation !== undefined) ||
    (hasActionField(action, 'targetGroups') && (action.targetGroups?.length ?? 0) > 1);
  let overflow = false;
  let visitedNodes = 0;
  // Keep permutation expansion bounded even when a caller supplies an
  // unreasonably large safe-integer limit; policy budgets remain authoritative.
  const maxVisitedNodes = limit >= 256 ? 16_384 : Math.max(limit * 64, 1_024);
  const record = (selected: string[]): void => {
    if (!validateActionTargets(G, pending, action, selected)) return;
    const key = selected.join('\u0000');
    if (seen.has(key)) return;
    seen.add(key);
    if (selections.length >= limit) {
      overflow = true;
      return;
    }
    selections.push([...selected]);
  };
  const visitCombinations = (start: number, selected: string[]): void => {
    if (overflow) return;
    visitedNodes += 1;
    if (visitedNodes > maxVisitedNodes) {
      overflow = true;
      return;
    }
    record(selected);
    for (let index = start; index < ids.length; index += 1) {
      visitCombinations(index + 1, [...selected, ids[index]]);
      if (overflow) return;
    }
  };
  const visitPermutations = (selected: string[]): void => {
    if (overflow) return;
    visitedNodes += 1;
    if (visitedNodes > maxVisitedNodes) {
      overflow = true;
      return;
    }
    record(selected);
    for (const id of ids) {
      if (selected.includes(id)) continue;
      visitPermutations([...selected, id]);
      if (overflow) return;
    }
  };
  if (orderSensitive) visitPermutations([]);
  else visitCombinations(0, []);
  return { selections, overflow, unsupported: false, orderSensitive };
}

function commitTargetedActivation(
  G: GameState,
  pending: GameState['pendingAbilities'][number],
  actionIndex: number,
  hasTargets: boolean,
): void {
  if (optionalRaidAttachmentUse(pending) === 'target') {
    if (hasTargets && canCommitRaidAttachment(G, pending, actionIndex)) {
      markAbilityUsed(G, pending.ability, pending.playerId);
    }
    return;
  }
  if (actionIndex !== 0 || (pending.ability.namedTurnLimit && !hasTargets)) return;
  if (isCancellableEnergySelection(pending)) {
    markAbilityUsed(G, pending.ability, pending.playerId);
    recordActivateMainHistoryIfRequired(G, pending, pending.playerId);
  } else if (isCancellableAttackSwap(pending) || commitsOnConfirmedTarget(pending, hasTargets)) {
    markAbilityUsed(G, pending.ability, pending.playerId);
  }
}

function canCommitRaidAttachment(
  G: GameState,
  pending: GameState['pendingAbilities'][number],
  actionIndex: number,
): boolean {
  const action = pending.ability.actions[actionIndex];
  const key = pending.ability.namedOPT;
  return (
    !!key &&
    action.type === 'placeUnder' &&
    action.destinationTarget === 'triggeringCard' &&
    !G.turnHistory.usedNamedAbilities.includes(`${pending.playerId}:${key}`)
  );
}
function commitsOnConfirmedTarget(
  pending: GameState['pendingAbilities'][number],
  hasTargets: boolean,
) {
  return (
    hasTargets &&
    (!!pending.ability.namedTurnLimit ||
      defersOptionalTargetLimit(pending) ||
      isOptionalAttackTargetForLineMove(pending))
  );
}

function consumeTargetReplacementEffect(G: GameState, action: EffectAction): void {
  const replacementEffectId = hasActionField(action, 'targetReplacementEffectId')
    ? action.targetReplacementEffectId
    : undefined;
  if (!replacementEffectId) return;

  clearResolvedFieldEffects(
    G,
    (effect) =>
      effect.type === 'replacementEffect' &&
      effect.replacementEffectId === replacementEffectId &&
      effect.oneShot !== false,
  );
}

function validateActionTargets(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
  targets: string[],
): boolean {
  if (action.type === 'dealDamage') {
    return isDamageLifeSelectionValid(G, action, pending.playerId, targets);
  }
  if (action.type === 'placeUnder' && G.activeResolution?.placeUnderTargetSourceIds?.length) {
    return isPlaceUnderDestinationSelectionValid(action, targets);
  }
  if (!hasRequiredTargets(G, pending, action, targets)) {
    logger.debug(
      `executeActionStep returning INVALID: targets.length (${targets.length}) does not satisfy selection requirements`,
    );
    return false;
  }
  if (!hasValidGroupedSelection(G, pending, action, targets)) {
    logger.debug('executeActionStep returning INVALID: grouped selection relation failed');
    return false;
  }
  if (
    isUnderMoveChoice(action) &&
    !areUnderMoveTargetsValid(
      G,
      action,
      targets,
      pending.sourceCardId,
      pending.playerId,
      pending.context,
    )
  ) {
    return false;
  }
  return validateFinalTargetSelection(G, pending, action, targets);
}

function isPrivateHandStep(action: EffectAction) {
  if (action.type === 'reveal') return action.keepHidden === 1;
  return (
    action.type === 'moveToZone' &&
    !!action.restrictions?.savedResultKey &&
    action.restrictions.zones?.includes('hand') &&
    action.restrictions.maxSelection === 1
  );
}

function usesSavedSelection(action: EffectAction): boolean {
  if (action.type === 'placeUnder') return !!action.saveResultAs;
  if (!hasActionField(action, 'conditionalRestrictions')) return false;
  return !!action.conditionalRestrictions?.some(({ conditions }) =>
    conditions?.some((condition) => 'resultKey' in condition),
  );
}

// Recheck the current candidates before saving a placement or using a
// previous result to qualify a selection. Count checks remain independent.
function matchesLiveSelection(
  G: GameState,
  pending: GameState['pendingAbilities'][number],
  action: EffectAction,
  targets: string[],
): boolean {
  const privateHand = isPrivateHandStep(action);
  const swap = isCancellableAttackSwap(pending);
  if (!privateHand && !swap && !usesSavedSelection(action)) return true;
  if (privateHand && targets.length > 1) return false;
  if (swap && targets.length !== 1) return false;
  const valid = getValidTargetsForAction(
    G,
    action,
    pending.playerId,
    pending.sourceCardId,
    pending.context,
  );
  return targets.every((id) => valid.includes(id));
}

function validateFinalTargetSelection(
  G: GameState,
  pending: GameState['pendingAbilities'][number],
  action: EffectAction,
  targets: string[],
): boolean {
  if (!matchesLiveSelection(G, pending, action, targets)) return false;
  if (
    filterSavedLineMoveChoices(G, action, pending.playerId, pending.sourceCardId, targets)
      .length !== targets.length
  )
    return false;
  return (
    canPlaySelectedCardsInEmptySlots(G, action, pending.playerId, targets) &&
    isWithinFieldSelectionStatSum(G, action, targets, pending) &&
    canConfirmSimultaneousLineMove(G, pending, action, targets)
  );
}

function executeConfirmedAction(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  actionToResolve: EffectAction,
  targets: string[],
  previousTargets?: string[],
): ActionStepResult {
  if (!G.activeResolution) return { status: 'INVALID' };
  setActionTargets(actionToResolve, targets);
  setLineMoveOutcomes(G, actionToResolve);
  saveConfirmedTargetsForAction(G, actionToResolve, targets);
  recordTargetGroupForAction(G, actionToResolve, targets);
  const executionContext = createConfirmedActionContext(
    pending.context,
    previousTargets,
    pending.playerId,
  );
  // Life damage and private reservations do not replace an ability's last chosen target.
  if (
    actionToResolve.type === 'dealDamage' ||
    (actionToResolve.type === 'reveal' && actionToResolve.keepHidden)
  )
    G.activeResolution.targets = [];
  else recordTargetHistoryForAction(G, actionToResolve, targets);
  const initialCount = G.activeResolution.lastActionResultCount || 0;

  const result = executeActions(
    G,
    [actionToResolve],
    pending.sourceCardId,
    pending.playerId,
    initialCount,
    executionContext,
  );

  restoreGroupedPreviousTargets(G, actionToResolve, previousTargets);

  return handleActionResult(G, result, pending.playerId);
}

function createConfirmedActionContext(
  context: TriggerContext | undefined,
  previousTargets: string[] | undefined,
  playerId: string,
): TriggerContext | undefined {
  if (!previousTargets || previousTargets.length === 0) return context;
  return {
    playerId,
    ...context,
    lastChosenConditionTargetIds: [...previousTargets],
  };
}

function setLineMoveOutcomes(G: GameState, action: EffectAction): void {
  if (action.type !== 'lineMove') return;
  action.lineMoveOutcomes = G.activeResolution?.lineMoveOutcomes;
  if (G.activeResolution) {
    G.activeResolution.lineMoveOutcomes = undefined;
  }
}

function isGroupedTargetAction(action: EffectAction): action is GroupedTargetAction {
  return (
    hasActionField(action, 'target') &&
    hasActionField(action, 'targetGroups') &&
    Boolean(action.targetGroups?.length)
  );
}

function hasCustomSelectionCount(action: EffectAction, targetCount: number): boolean | undefined {
  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  if (restrictions?.allowedSelectionCounts) {
    return restrictions.allowedSelectionCounts.includes(targetCount);
  }

  const selectionRelation = hasActionField(action, 'selectionRelation')
    ? action.selectionRelation
    : undefined;
  const count = hasActionField(action, 'count') ? action.count : undefined;
  if (selectionRelation && typeof count === 'number') {
    return targetCount === count;
  }

  return undefined;
}

function hasRequiredTargets(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
  targets: string[],
): boolean {
  if (isUnderMoveChoice(action)) return true; // Revalidated with candidate membership.
  if (isSavedResultPlayAction(action)) return hasSavedResultPlaySelectionCount(action, targets);
  if (isGroupedTargetAction(action)) return hasRequiredGroupedTargets(action, targets);

  return isSelectionCountValid(G, pending, action, targets.length);
}
function isSelectionCountValid(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
  count: number,
): boolean {
  const scaled = getScaledSelectionLimit(
    G,
    action,
    pending.sourceCardId,
    pending.playerId,
    pending.ability,
  );
  if (scaled !== undefined && count > scaled) return false;
  const customCountResult = hasCustomSelectionCount(action, count);
  if (customCountResult !== undefined) return customCountResult;
  if (count < getTargetSelectionMinimum(action, pending.ability)) return false;
  if (scaled !== undefined) return true;
  const maximum = getExplicitMaxSelection(action) ?? getFallbackMaxSelection(G, pending, action);
  return count <= maximum;
}

function getFallbackMaxSelection(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
): number {
  if (pending.ability.timing === 'onTrigger' && pending.ability.triggerType === 'special') return 1;
  const count = getEffectiveCount(G, action, pending.sourceCardId, pending.playerId);
  return typeof count === 'number' ? count : Infinity;
}

function getExplicitMaxSelection(action: EffectAction): number | undefined {
  const restrictions = hasActionField(action, 'restrictions') ? action.restrictions : undefined;
  const maxSelection = hasActionField(action, 'maxSelection') ? action.maxSelection : undefined;
  return restrictions?.maxSelection ?? maxSelection;
}

function isSavedResultPlayAction(
  action: EffectAction,
): action is Extract<EffectAction, { type: 'playCard' }> {
  return action.type === 'playCard' && action.target === 'savedResult';
}

function hasSavedResultPlaySelectionCount(
  action: Extract<EffectAction, { type: 'playCard' }>,
  targets: string[],
): boolean {
  const minSelection = action.minSelection ?? 0;
  const maxSelection = action.maxSelection ?? Infinity;
  return targets.length >= minSelection && targets.length <= maxSelection;
}

function hasRequiredGroupedTargets(action: GroupedTargetAction, targets: string[]): boolean {
  if (hasRangeTargetGroups(action)) return true;
  return (
    targets.length >=
    (action.targetGroups ?? []).reduce((total, group) => total + getExactGroupCount(group), 0)
  );
}

function hasValidGroupedSelection(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
  targets: string[],
): boolean {
  if (action.type === 'moveGroupedCards') {
    return isMoveGroupedCardsSelectionValid(
      G,
      action,
      pending.sourceCardId,
      pending.playerId,
      targets,
    );
  }

  if (
    action.type !== 'swap' &&
    hasActionField(action, 'target') &&
    hasActionField(action, 'selectionRelation') &&
    action.selectionRelation &&
    !hasValidSelectionRelation(G, pending, action, targets)
  ) {
    return false;
  }

  if (!isGroupedTargetAction(action)) return true;

  if (hasRangeTargetGroups(action)) {
    return hasValidRangeGroupedSelection(G, pending, action, targets);
  }

  return hasValidExactGroupedSelection(G, pending, action, targets);
}

function hasValidRangeGroupedSelection(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: GroupedTargetAction,
  targets: string[],
): boolean {
  return isRangeTargetGroupSelectionValid(
    G,
    action,
    pending.sourceCardId,
    pending.playerId,
    targets,
    pending.context,
    'complete',
  );
}

function hasValidExactGroupedSelection(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: GroupedTargetAction,
  targets: string[],
): boolean {
  let offset = 0;
  const targetGroups = action.targetGroups ?? [];
  for (const group of targetGroups) {
    const count = getExactGroupCount(group);
    const groupTargets = targets.slice(offset, offset + count);
    if (groupTargets.length !== count) return false;

    const groupAction = withActionFields(action, {
      chosenTargets: targets.slice(0, offset),
      targetGroups: undefined,
      restrictions: group.restrictions,
    });
    const validGroupTargets = getValidTargetsForAction(
      G,
      groupAction,
      pending.playerId,
      pending.sourceCardId,
      pending.context,
    );
    if (groupTargets.some((targetId) => !validGroupTargets.includes(targetId))) {
      return false;
    }

    offset += count;
  }

  return offset === targets.length;
}

function getExactGroupCount(
  group: NonNullable<GroupedTargetAction['targetGroups']>[number],
): number {
  if ('count' in group && typeof group.count === 'number') return group.count;
  return 'maxCount' in group ? group.maxCount : 0;
}

function hasValidSelectionRelation(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: SelectionRelationAction,
  targets: string[],
): boolean {
  for (let index = 0; index < targets.length; index++) {
    const targetId = targets[index];
    const actionWithPreviousTargets = withActionFields(action, {
      chosenTargets: targets.slice(0, index),
    });
    const validTargets = getValidTargetsForAction(
      G,
      actionWithPreviousTargets,
      pending.playerId,
      pending.sourceCardId,
      pending.context,
    );
    if (!validTargets.includes(targetId)) return false;
  }

  return matchesSelectionRelation(G, action.selectionRelation, targets);
}

function handleActionResult(
  G: GameState,
  result: number | ResolutionResult,
  fallbackPlayerId: string,
):
  | { status: 'CONTINUE'; initialCount: number }
  | { status: 'WAITING_FOR_INPUT'; stage: Stage; playerId: string }
  | { status: 'INVALID' } {
  if (typeof result === 'object' && 'status' in result) {
    if (!result.stage) return { status: 'INVALID' };
    return {
      status: 'WAITING_FOR_INPUT',
      stage: result.stage,
      playerId: result.playerId || fallbackPlayerId,
    };
  }

  if (!G.activeResolution) return { status: 'INVALID' };

  G.activeResolution.lastActionResultCount = result as number;
  G.activeResolution.actionIndex = (G.activeResolution.actionIndex || 0) + 1;
  // Profile choices belong to the completed move action only. Keep them while
  // a replacement interrupts resolution, but never let them affect a later
  // hand-to-sideline action after this successful action advances the index.
  G.activeResolution.handToSidelineEnergyProfiles = undefined;
  G.activeResolution.pendingHandToSidelineEnergyDecision = undefined;
  return { status: 'CONTINUE', initialCount: result as number };
}

function executeNonInteractiveTail(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  initialCount: number,
  previousTargets?: string[],
): ActionStepResult {
  if (!G.activeResolution) return { status: 'INVALID' };

  let runningCount = initialCount;
  while (G.activeResolution.actionIndex! < pending.ability.actions.length) {
    const rawNextAction = pending.ability.actions[G.activeResolution.actionIndex!];
    const tailTargets = getTailTargets(G, previousTargets);
    const nextAction = buildTailAction(rawNextAction, tailTargets);
    if (isInteractiveAction(nextAction)) break;

    const handledResult = executeTailAction(G, pending, nextAction, tailTargets, runningCount);
    if (handledResult.status !== 'CONTINUE') return handledResult;
    runningCount = handledResult.initialCount;
  }

  return { status: 'CONTINUE', initialCount: runningCount };
}

function getTailTargets(G: GameState, previousTargets?: string[]): string[] {
  if (previousTargets && previousTargets.length > 0) return previousTargets;
  return G.activeResolution?.targetHistory?.at(-1) ?? G.activeResolution?.targets ?? [];
}

function buildTailAction(action: EffectAction, tailTargets: string[]): EffectAction {
  if (
    tailTargets.length === 0 ||
    !hasActionField(action, 'target') ||
    action.target !== 'lastChosen'
  )
    return { ...action };
  return { ...action, chosenTargets: [...tailTargets] };
}

function executeTailAction(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
  action: EffectAction,
  tailTargets: string[],
  runningCount: number,
): ActionStepResult {
  if (!G.activeResolution) return { status: 'INVALID' };
  if (tailTargets.length > 0) {
    G.activeResolution.targets = tailTargets;
  }
  G.activeResolution.lastActionResultCount = runningCount;

  const result = executeActions(
    G,
    [action],
    pending.sourceCardId,
    pending.playerId,
    runningCount,
    pending.context,
  );

  return handleActionResult(G, result, pending.playerId);
}

export function setActionTargets(action: EffectAction, targets: string[]): void {
  if (shouldSetActionTargets(action)) {
    action.chosenTargets = targets;
  }
}

function shouldSetActionTargets(action: EffectAction): boolean {
  if (action.type === 'dealDamage') return true;
  if (!hasActionField(action, 'target')) {
    return ACTION_TYPES_WITH_CONFIRMED_TARGETS.has(action.type);
  }
  // Triggering-card actions need the confirmed selection copied onto the
  // action even when it is an explicit empty list. Otherwise resolution
  // treats the omitted field as the automatic event-card reference.
  if (action.target === 'triggeringCard') return true;
  return (
    action.target === 'choice' ||
    action.target === 'opponentChoice' ||
    action.target === 'opponentDecision' ||
    ACTION_TYPES_WITH_CONFIRMED_TARGETS.has(action.type)
  );
}

function recordConfirmedTargets(G: GameState, targets: string[]): void {
  if (!G.activeResolution) return;
  const history = G.activeResolution.targetHistory ?? [];
  const previousTargets = history[history.length - 1];
  if (
    previousTargets &&
    previousTargets.length === targets.length &&
    previousTargets.every((target, index) => target === targets[index])
  ) {
    return;
  }

  G.activeResolution.targetHistory = [...(G.activeResolution.targetHistory ?? []), targets];
}

export function recordTargetHistoryForAction(
  G: GameState,
  action: EffectAction,
  targets: string[],
): void {
  if (action.type === 'moveGroupedCards' || action.type === 'dealDamage') return;
  recordConfirmedTargets(G, targets);
}

function isSavedResultTarget(action: EffectAction): boolean {
  if (!hasActionField(action, 'target')) return false;
  return action.target === 'savedResult' || action.target === 'savedResultRemainder';
}

type SavableTargetAction = ActionWithField<'resultKey', EffectAction> & { resultKey: string };

function isSavableTargetAction(action: EffectAction): action is SavableTargetAction {
  if (!hasActionField(action, 'resultKey') || !action.resultKey) {
    return false;
  }
  return !isSavedResultTarget(action);
}

function appendConfirmedTargets(
  savedActionResults: Record<string, string[]>,
  resultKey: string,
  targets: string[],
): void {
  if (targets.length === 0) return;
  const previous = savedActionResults[resultKey] ?? [];
  savedActionResults[resultKey] = [...previous, ...targets];
}

export function saveConfirmedTargetsForAction(
  G: GameState,
  action: EffectAction,
  targets: string[],
): void {
  if (!G.activeResolution || !isSavableTargetAction(action)) return;

  if (!G.activeResolution.savedActionResults) {
    G.activeResolution.savedActionResults = {};
  }

  if (hasActionField(action, 'saveMode') && action.saveMode === 'append') {
    appendConfirmedTargets(G.activeResolution.savedActionResults, action.resultKey, targets);
    return;
  }

  G.activeResolution.savedActionResults[action.resultKey] = [...targets];
}

export function recordTargetGroupForAction(
  G: GameState,
  action: EffectAction,
  targets: string[],
): void {
  if (!G.activeResolution || !hasActionField(action, 'targetGroup') || !action.targetGroup) return;
  if (!G.activeResolution.targetGroups) {
    G.activeResolution.targetGroups = {};
  }
  G.activeResolution.targetGroups[action.targetGroup] = [...targets];
}

function restoreGroupedPreviousTargets(
  G: GameState,
  action: EffectAction,
  previousTargets?: string[],
): void {
  if (action.type !== 'moveGroupedCards' || !previousTargets || !G.activeResolution) return;
  G.activeResolution.targets = previousTargets;
}
