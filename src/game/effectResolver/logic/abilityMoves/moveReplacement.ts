import { markAbilityUsed } from '../../mutators/markAbilityUsed';
import { handleCostPayment } from '../confirmAbilityTargets/handleCostPayment';
import { resumeOverflowChoice } from './placementOrchestration';
import { findCardAbilityById } from '../../../selectors/cardRuntime';
import {
  ActionZones,
  EffectAction,
  GameState,
  INVALID_MOVE,
  PendingMoveReplacement,
  ResolutionDecisionToken,
} from '@core-types';
import { captureRaidBaseResult } from '../../../actions/saveRaidBase';
import { appendSavedSidelineResult } from '../../../actions/saveActionResult';
import { continueBpChange } from '../../../actions/modifyBP';
import { continueBpRetirement } from '../../../actions/retireZeroBp';
import { recordResolvedBp } from '../../../attributes/recordResolvedBp';
import { moveCard } from '../../../movement/movement';
import {
  clearReplayedMovementReplacement,
  getPlaceUnderContinuationAction,
  getPlaceUnderContinuationVisibility,
  replayMovementReplacement,
  storeReplacementFieldPlacementBatch,
} from '../../../movement/continuations';
import {
  commitMovementReplacementDecision,
  getDeclinedMovementReplacement,
} from '../../../movement/replacementDecision';
import { checkRestrictions, findCardById, findCardContainer, getTurnPlayerId } from '../../queries';
import { hasActionField } from '../../queries/actionLike';
import { isOwnerChosenMove } from '../../queries/isOwnerChosenMove';
import { isProtectedFromAction } from '../../queries/isProtectedFromAction';
import { isAreaTarget } from '../../queries/resolveTargetIds';
import { ResolutionResult } from '../../types';
import { dispatchResumedActionEvents, executeActions } from '../../execute';
import { switchStateHandler } from '../../../actions/switchState';
import { recordSuccessfulSavedMove } from '../../../actions/saveActionResult';
import { moveTargetCards } from '../../../actions/moveToZone';
import { resolveOtherLineDestination } from '../../queries/resolveOtherLineDestination';
import { resolvePendingAbilityQueue } from '../pendingAbility/resolvePendingAbilityQueue';
import { finishWinningBattle } from '../combat/resolveCombatResult';
import { queueAbilityInstance } from '../../mutators/queueAbilityInstance';
import { getPower } from '../../queries/getPower';
import { commitInterruptedBpRangeUse } from '../../bpRangeModifiers';
import { recordSuccessfulAttachmentMove } from '../pendingAbility/optionalRaidAttachmentUse';

function getPendingReplacement(G: GameState): PendingMoveReplacement | undefined {
  return G.activeResolution?.pendingMoveReplacement;
}

function isWaitingResult(result: unknown): result is ResolutionResult {
  return typeof result === 'object' && result !== null && 'status' in result;
}

function asActionZone(zone: string): ActionZones | undefined {
  const actionZones: ActionZones[] = [
    'frontLine',
    'energyLine',
    'removal',
    'hand',
    'deck',
    'sidelined',
    'life',
    'under',
    'otherLine',
    'none',
  ];
  return actionZones.includes(zone as ActionZones) ? (zone as ActionZones) : undefined;
}

function isProtectedContinuationTarget(
  G: GameState,
  pending: PendingMoveReplacement,
  continuation: NonNullable<PendingMoveReplacement['continuation']>,
  card: ReturnType<typeof findCardById>,
): boolean {
  if (!card) return false;
  const { action, playerId } = continuation;
  const bypassChooseProtection =
    isOwnerChosenMove(G, action, playerId, card.gameCardId) ||
    (!!action && hasActionField(action, 'target') && isAreaTarget(action.target));
  if (continuation.actionType === 'sideline') {
    return isProtectedFromAction(
      G,
      card,
      'sideline',
      continuation.playerId,
      undefined,
      bypassChooseProtection,
    );
  }
  return isProtectedFromAction(
    G,
    card,
    'moveToZone',
    continuation.playerId,
    asActionZone(pending.originalMove.toZone),
    bypassChooseProtection,
  );
}

function getPlaceUnderContinuationOptions(
  action: ReturnType<typeof getPlaceUnderContinuationAction>,
  destinationId: string | undefined,
) {
  return action?.transferMode === 'privateGroup' && destinationId
    ? { privateGroupDestinationId: destinationId }
    : undefined;
}

function moveContinuationTarget(
  G: GameState,
  pending: PendingMoveReplacement,
  targetId: string,
): ResolutionResult | boolean {
  const continuation = pending.continuation;
  if (!continuation) return false;

  if (continuation.actionType === 'modifyBP') {
    return modifyBpContinuationTarget(G, pending, targetId);
  }

  const card = findCardById(G, targetId);
  if (isProtectedContinuationTarget(G, pending, continuation, card)) return false;

  const placeUnderAction = getPlaceUnderContinuationAction(continuation);
  const eventStart = G.turnHistory.events.length;
  const result = moveCard(
    G,
    targetId,
    pending.originalMove.toZone,
    pending.originalMove.sourceCardId,
    undefined,
    pending.originalMove.cause,
    pending.originalMove.moveLocation,
    pending.originalMove.faceUpTopCard ?? false,
    getPlaceUnderContinuationVisibility(placeUnderAction),
    getPlaceUnderContinuationOptions(placeUnderAction, pending.originalMove.sourceCardId),
  );

  if (isWaitingResult(result)) return result;
  recordContinuationMoveResult(G, pending, targetId, eventStart);
  return true;
}

function recordContinuationMoveResult(
  G: GameState,
  pending: PendingMoveReplacement,
  targetId: string,
  eventStart: number,
): void {
  const continuation = pending.continuation;
  if (!continuation) return;
  const placeUnderAction = getPlaceUnderContinuationAction(continuation);
  if (placeUnderAction) {
    recordSuccessfulAttachmentMove(G, placeUnderAction, targetId, eventStart);
  }
}

function modifyBpContinuationTarget(
  G: GameState,
  pending: PendingMoveReplacement,
  targetId: string,
): ResolutionResult | boolean {
  const context = getModifyBpContinuationContext(pending);
  if (!context) return false;

  const card = findCardById(G, targetId);
  if (!card) return false;
  if (!canApplyModifyBpContinuation(G, card, context)) return false;

  applyModifyBpContinuation(G, card, context);

  const turnPlayerId =
    getTurnPlayerId(G, { turnPlayerId: pending.originalMove.turnPlayerId }) ?? G.turnPlayerId;
  if (context.amount >= 0 || getPower(card, G, undefined, turnPlayerId) > 0) return false;

  const result = moveCard(G, targetId, 'sidelined', context.sourceCardId, undefined, {
    category: 'rule',
    kind: 'bpReductionToZero',
    sourceCardId: context.sourceCardId,
  });

  return isWaitingResult(result) ? result : true;
}

type ModifyBpContinuationContext = {
  action: NonNullable<NonNullable<PendingMoveReplacement['continuation']>['action']>;
  amount: number;
  playerId: string;
  sourceCardId: string;
};

function getModifyBpContinuationContext(
  pending: PendingMoveReplacement,
): ModifyBpContinuationContext | undefined {
  const continuation = pending.continuation;
  if (continuation?.actionType !== 'modifyBP') return undefined;
  if (!continuation.action) return undefined;
  if (continuation.amount === undefined) return undefined;
  if (!continuation.sourceCardId) return undefined;

  return {
    action: continuation.action,
    amount: continuation.amount,
    playerId: continuation.playerId,
    sourceCardId: continuation.sourceCardId,
  };
}

function canApplyModifyBpContinuation(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  context: ModifyBpContinuationContext,
): boolean {
  if (
    isProtectedFromAction(
      G,
      card,
      'modifyBP',
      context.playerId,
      undefined,
      hasActionField(context.action, 'target') && isAreaTarget(context.action.target),
      context.amount,
    )
  )
    return false;
  if (!hasActionField(context.action, 'restrictions')) return true;
  return checkRestrictions(G, card, context.action, context.sourceCardId, context.playerId);
}

function applyModifyBpContinuation(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  context: ModifyBpContinuationContext,
): void {
  recordResolvedBp(G, {
    targetCardId: card.gameCardId,
    sourceCardId: context.sourceCardId,
    sourceAbilityId:
      G.activeResolution?.sourceCardId === context.sourceCardId
        ? G.activeResolution.ability?.id
        : undefined,
    playerId: context.playerId,
    amount: context.amount,
    duration:
      context.action.type === 'modifyBP' && context.action.duration === 'untilStartOfNextTurn'
        ? 'untilStartOfNextTurn'
        : 'turn',
  });
}

function getContinuationResultCount(
  continuation: PendingMoveReplacement['continuation'],
  runningCount: number,
): number {
  return continuation?.resultCount ?? runningCount;
}

function continueReplacementAction(
  G: GameState,
  pending: PendingMoveReplacement,
  nextCount: number,
): ResolutionResult | number {
  const continuation = pending.continuation;
  if (pending.bpChange) {
    const result = continueBpChange(G, pending.bpChange);
    dispatchResumedActionEvents(G, pending.bpChange.playerId);
    return result;
  }
  if (continuation?.bpRetirement) {
    return continueBpRetirement(
      G,
      { ...continuation, bpRetirement: continuation.bpRetirement },
      nextCount,
    );
  }
  if (!continuation || continuation.remainingTargetIds.length === 0) {
    return getContinuationResultCount(continuation, nextCount);
  }
  if (continuation.actionType === 'moveToZone') {
    return continueZoneMovement(G, pending.originalMove, continuation, nextCount);
  }
  return continueOtherReplacementAction(G, pending, continuation, nextCount);
}

function continueOtherReplacementAction(
  G: GameState,
  pending: PendingMoveReplacement,
  continuation: NonNullable<PendingMoveReplacement['continuation']>,
  nextCount: number,
): ResolutionResult | number {
  let runningCount = nextCount;
  const remaining = continuation.remainingTargetIds;

  for (let i = 0; i < remaining.length; i++) {
    const targetId = remaining[i];
    const eventStart = G.turnHistory.events.length;
    const saveBase = captureRaidBaseResult(G, continuation.action, targetId);
    const result = moveContinuationTarget(G, pending, targetId);

    if (isWaitingResult(result)) {
      storeReplacementFieldPlacementBatch(
        G,
        pending,
        remaining.slice(i + 1),
        runningCount,
        asActionZone(pending.originalMove.toZone) ?? 'none',
      );
      if (G.activeResolution?.pendingMoveReplacement) {
        G.activeResolution.pendingMoveReplacement.continuation = {
          actionType: continuation.actionType,
          remainingTargetIds: remaining.slice(i + 1),
          runningCount,
          resultCount: continuation.resultCount,
          playerId: continuation.playerId,
          sourceCardId: continuation.sourceCardId,
          amount: continuation.amount,
          action: continuation.action,
        };
      }
      return result;
    }

    if (result && shouldIncrementContinuationCount(continuation)) {
      saveBase?.();
      saveSidelineContinuationResult(G, continuation, targetId, eventStart);
      runningCount++;
    }
  }

  return getContinuationResultCount(continuation, runningCount);
}

function continueZoneMovement(
  G: GameState,
  original: PendingMoveReplacement['originalMove'],
  continuation: NonNullable<PendingMoveReplacement['continuation']>,
  runningCount: number,
): number | ResolutionResult {
  const action = getZoneMoveAction(continuation);
  const destination = action?.destinationZone ?? asActionZone(original.toZone);
  if (!destination) return getContinuationResultCount(continuation, runningCount);
  const { sourceCardId: attachmentHostId = '', cause, moveLocation, faceUpTopCard } = original;
  const {
    sourceCardId = attachmentHostId,
    sourceAbilityId,
    timing: sourceTiming,
    movementBatchId = '',
  } = cause ?? {};
  return moveTargetCards(
    G,
    continuation.remainingTargetIds,
    {
      targetZone: destination,
      sourceCardId,
      attachmentHostId,
      playerId: continuation.playerId,
      context: {
        triggerContext: G.activeResolution?.context,
        resolvingPlayerId: continuation.playerId,
        sourceAbilityId,
        sourceTiming,
      },
      moveLocation,
      faceUpTopCard,
      movementBatchId,
      action,
      movementCause: cause,
      isAreaEffect: isAreaZoneMove(action),
      resultCount: continuation.resultCount,
    },
    runningCount,
  );
}

function getZoneMoveAction(continuation: PendingMoveReplacement['continuation']) {
  const action = continuation?.action;
  return action?.type === 'moveToZone' ? action : undefined;
}

function isAreaZoneMove(action: ReturnType<typeof getZoneMoveAction>): boolean {
  return !action || isAreaTarget(action.target);
}

function shouldIncrementContinuationCount(
  continuation: NonNullable<PendingMoveReplacement['continuation']>,
): boolean {
  if (continuation.actionType !== 'modifyBP') return true;
  return (
    continuation.action?.type === 'modifyBP' &&
    continuation.action.resultCountMode === 'bpReductionToZero'
  );
}

function saveSidelineContinuationResult(
  G: GameState,
  continuation: NonNullable<PendingMoveReplacement['continuation']>,
  cardId: string,
  eventStart: number,
): void {
  if (continuation.actionType !== 'sideline') return;
  if (continuation.action?.type !== 'sideline') return;
  appendSavedSidelineResult(G, continuation.action.saveResultAs, cardId, eventStart);
}

function getReplacementResolutionCount(
  pending: PendingMoveReplacement,
  replacementSucceeded = false,
): number {
  const runningCount = pending.continuation?.runningCount ?? 0;
  return runningCount + (replacementSucceeded ? 0 : getReplacementCountIncrement(pending));
}

function getReplacementCountIncrement(pending: PendingMoveReplacement): number {
  const continuation = pending.continuation;
  if (!continuation) return 1;
  if (continuation.bpRetirement) {
    return Number(continuation.bpRetirement.countedTargetIds.includes(pending.originalMove.cardId));
  }
  return shouldIncrementContinuationCount(continuation) ? 1 : 0;
}

function advanceInterruptedAction(G: GameState, pending: PendingMoveReplacement): void {
  const actionIndex = pending.originalMove.actionIndex;
  if (actionIndex === undefined) return;
  if (!G.activeResolution || G.activeResolution.actionIndex !== actionIndex) return;

  commitInterruptedBpRangeUse(G, actionIndex);
  G.activeResolution.actionIndex = actionIndex + 1;
}

function isNewZeroBpCard(
  G: GameState,
  cardId: string,
  attemptedCardIds: string[],
  turnPlayerId?: string,
): boolean {
  if (attemptedCardIds.includes(cardId)) return false;
  const location = findCardContainer(G, cardId);
  if (!location || (location.zone !== 'frontLine' && location.zone !== 'energyLine')) return false;
  const card = findCardById(G, cardId);
  return !!card && getPower(card, G, location.playerId, turnPlayerId) <= 0;
}

function continuePaidReplacementCleanup(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
  positiveFieldCardIds: string[],
  attemptedCardIds: string[] = [],
): ResolutionResult {
  if (pending.continuation?.bpRetirement) {
    return finishMoveReplacement(
      G,
      playerId,
      pending,
      getReplacementResolutionCount(pending, true),
    );
  }
  const turnPlayerId = getTurnPlayerId(G, { turnPlayerId: pending.originalMove.turnPlayerId });
  for (const cardId of positiveFieldCardIds) {
    if (!isNewZeroBpCard(G, cardId, attemptedCardIds, turnPlayerId)) continue;
    attemptedCardIds.push(cardId);
    const result = moveCard(G, cardId, 'sidelined', pending.replacement.sourceCardId, undefined, {
      category: 'rule',
      kind: 'bpReductionToZero',
      sourceCardId: pending.replacement.sourceCardId,
      sourcePlayerId: playerId,
      sourceAbilityId: pending.replacement.abilityId,
    });
    if (isWaitingResult(result)) {
      const nested = getPendingReplacement(G);
      if (nested) {
        nested.paidReplacementContinuation = {
          pending,
          positiveFieldCardIds,
          attemptedCardIds,
        };
      }
      return result;
    }
  }
  return finishMoveReplacement(G, playerId, pending, getReplacementResolutionCount(pending, true));
}

function finishMoveReplacement(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
  nextCount: number,
): ResolutionResult {
  if (pending.paidReplacementContinuation) {
    const paidContinuation = pending.paidReplacementContinuation;
    const continuationResult = continueReplacementAction(
      G,
      pending,
      getReplacementResolutionCount(pending),
    );
    if (isWaitingResult(continuationResult)) {
      return continuationResult;
    }
    pending.paidReplacementContinuation = undefined;
    return continuePaidReplacementCleanup(
      G,
      paidContinuation.pending.replacement.playerId,
      paidContinuation.pending,
      paidContinuation.positiveFieldCardIds,
      paidContinuation.attemptedCardIds,
    );
  }
  if (pending.resume?.kind === 'combatBattle') {
    return finishCombatMoveReplacement(G, playerId, pending);
  }

  const continuationResult = continueReplacementAction(G, pending, nextCount);
  if (typeof continuationResult === 'object' && 'status' in continuationResult) {
    return continuationResult;
  }

  if (G.activeResolution) {
    advanceInterruptedAction(G, pending);
    G.activeResolution.lastActionResultCount = continuationResult;
  }
  return resolvePendingAbilityQueue(
    G,
    G.activeResolution?.playerId ?? playerId,
    continuationResult,
  );
}

/**
 * The battle has already reached a result before its move paused. Resume at
 * the next FSM phase; never call battle resolution again (which would rest a
 * blocker and emit battle/Impact effects a second time).
 */
function finishCombatMoveReplacement(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
): ResolutionResult {
  const resume = pending.resume;
  if (!resume || resume.kind !== 'combatBattle') {
    return { status: 'COMPLETE', playerId };
  }

  const attacker = findCardById(G, resume.attackerId);
  const blocker = findCardById(G, resume.blockerId);
  if (attacker && blocker) {
    finishWinningBattle(G, attacker, blocker, resume.playerId);
  }

  if (G.combatState) {
    G.combatState.battleResult = resume.battleResult;
    G.combatState.phase =
      resume.battleResult === 'win' ? 'RESOLVING_ATTACK_WIN_TRIGGERS' : 'RESOLVING_LIFE_TRIGGERS';
  }
  G.activeResolution = undefined;
  return { status: 'COMPLETE', playerId: resume.playerId };
}

// eslint-disable-next-line complexity
function replayOriginalMove(
  G: GameState,
  pending: PendingMoveReplacement,
  reason: 'declined' | 'failedPayment',
): ResolutionResult | number | void {
  const saveBase = captureRaidBaseResult(
    G,
    pending.continuation?.action,
    pending.originalMove.cardId,
  );
  const { result, sourceZone, placeUnderAction, eventStart } = replayMovementReplacement(
    G,
    pending,
    reason,
  );
  const original = pending.originalMove;
  if (isWaitingResult(result) && result.stage === 'pickFieldReplacement') {
    storeReplacementFieldPlacementBatch(
      G,
      pending,
      pending.continuation?.remainingTargetIds ?? [],
      pending.continuation?.runningCount ?? 0,
      getRequestedDestination(original.toZone, sourceZone) ?? 'none',
    );
    // Placement owns the continuation. The old offer's bypass must stop here.
    if (G.pendingPlayCard?.fieldPlacementContinuation) {
      clearReplayedMovementReplacement(G, pending);
    }
  }
  if (isWaitingResult(result)) return result;
  saveBase?.();
  if (original.toZone === 'sidelined' && pending.continuation?.actionType === 'sideline') {
    saveSidelineContinuationResult(G, pending.continuation, original.cardId, eventStart);
  }
  if (placeUnderAction) {
    recordSuccessfulAttachmentMove(G, placeUnderAction, original.cardId, eventStart);
  }
  if (pending.continuation?.actionType === 'moveToZone') {
    return recordReplayedZoneMove(G, pending, eventStart, sourceZone);
  }
  return result;
}

function getRequestedDestination(zone: string, sourceZone?: string) {
  const authoredZone = asActionZone(zone);
  return authoredZone && resolveOtherLineDestination(authoredZone, sourceZone ?? '');
}

function recordReplayedZoneMove(
  G: GameState,
  pending: PendingMoveReplacement,
  eventStart: number,
  sourceZone?: string,
): number {
  const { originalMove, continuation } = pending;
  const action = getZoneMoveAction(continuation);
  const destination = asActionZone(originalMove.toZone);
  const arrived =
    !!destination &&
    !!sourceZone &&
    recordSuccessfulSavedMove(
      G,
      action?.saveResultAs,
      originalMove.cardId,
      resolveOtherLineDestination(destination, sourceZone),
      eventStart,
    );
  return (continuation?.runningCount ?? 0) + Number(arrived);
}

function applySinglePostReplacementAction(
  G: GameState,
  action: EffectAction,
  replacedCardId: string,
  sourceCardId: string,
  playerId: string,
): void {
  if (action.type === 'switchState') {
    switchStateHandler(G, { ...action, target: 'self' }, replacedCardId, playerId, 0);
    return;
  }
  const previousTargets = G.activeResolution?.targets;
  if (G.activeResolution) {
    G.activeResolution.targets = [replacedCardId];
  }
  executeActions(G, [action], sourceCardId, playerId);
  if (G.activeResolution) {
    G.activeResolution.targets = previousTargets;
  }
}

function applyPostReplacementActions(
  G: GameState,
  pending: PendingMoveReplacement,
  playerId: string,
): void {
  const source = findCardById(G, pending.replacement.sourceCardId);
  const ability = findCardAbilityById(source, pending.replacement.abilityId, G);
  if (!ability) return;

  const replIndex = ability.actions.findIndex((a) => a.type === 'replacementEffect');
  const followUpActions = replIndex >= 0 ? ability.actions.slice(replIndex + 1) : [];
  if (followUpActions.length === 0) return;

  const replacedCardId = pending.originalMove.cardId;
  for (const action of followUpActions) {
    applySinglePostReplacementAction(
      G,
      action,
      replacedCardId,
      pending.replacement.sourceCardId,
      playerId,
    );
  }
}

function resumeSidelineCost(
  G: GameState,
  playerId: string,
  expectedDecision?: ResolutionDecisionToken,
  acceptedId?: string,
): ResolutionResult | typeof INVALID_MOVE {
  const active = G.activeResolution;
  const pending = getDeclinedMovementReplacement(G, playerId, expectedDecision);
  if (!active || !pending?.sidelineCost) return INVALID_MOVE;
  const cardId = pending.originalMove.cardId;
  if (acceptedId !== undefined && acceptedId !== cardId) return INVALID_MOVE;
  (active.sidelineCostChoices ??= []).push({
    cardId,
    accepted: acceptedId !== undefined,
    baseId: pending.replacement.directRaidBaseCardId,
  });
  active.pendingMoveReplacement = undefined;
  if (active.isPayingCost) {
    const result = handleCostPayment(G, G.pendingAbilities[0]);
    if (result.status === 'INVALID') return INVALID_MOVE;
    if (result.status === 'WAITING_FOR_INPUT') return result;
    return resolvePendingAbilityQueue(G, playerId, result.initialCount);
  }
  return resolvePendingAbilityQueue(G, playerId);
}

export function acceptMoveReplacement(
  G: GameState,
  playerId: string,
  cardId: string,
  expectedDecision?: ResolutionDecisionToken,
): ResolutionResult | typeof INVALID_MOVE {
  const offer = getPendingReplacement(G);
  if (offer?.lineOverflow) return resumeOverflowChoice(G, playerId, expectedDecision, cardId);
  if (offer?.sidelineCost) return resumeSidelineCost(G, playerId, expectedDecision, cardId);
  const outcome = commitMovementReplacementDecision(G, playerId, cardId, expectedDecision);
  if (outcome === INVALID_MOVE) return INVALID_MOVE;
  if (outcome.kind === 'waiting') return outcome.resolution;
  const { pending } = outcome;
  if (outcome.kind === 'failedPayment')
    return resumeReplayedMove(G, playerId, pending, 'failedPayment');
  if (outcome.kind === 'paid') {
    runPaidReplacementSuccess(G, playerId, pending);
    return continuePaidReplacementCleanup(G, playerId, pending, outcome.positiveFieldCardIds);
  }
  return finishAcceptedMove(G, playerId, pending, outcome);
}

function finishAcceptedMove(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
  outcome: { runFollowUp: boolean; suppressCountIncrement: boolean },
) {
  if (pending.replacement.effectType === 'moveToEnergyInstead')
    return finishEnergyReplacement(G, pending);
  if (outcome.runFollowUp) applyPostReplacementActions(G, pending, playerId);
  return finishMoveReplacement(
    G,
    playerId,
    pending,
    getReplacementResolutionCount(pending, outcome.suppressCountIncrement),
  );
}

export function finishEnergyReplacement(G: GameState, pending: PendingMoveReplacement) {
  const ability = getCapturedReplacementAbility(G, pending);
  if (ability) markAbilityUsed(G, ability, pending.replacement.playerId);
  const change = pending.bpChange;
  if (change) {
    change.targetIds.splice(change.nextIndex - 1, 1);
    change.nextIndex--;
  }
  return finishMoveReplacement(
    G,
    pending.replacement.playerId,
    pending,
    getReplacementResolutionCount(pending, true),
  );
}

function getCapturedReplacementAbility(G: GameState, pending: PendingMoveReplacement) {
  if (pending.replacement.providerAbility) return pending.replacement.providerAbility;
  const source = findCardById(G, pending.replacement.sourceCardId);
  return findCardAbilityById(source, pending.replacement.abilityId, G);
}

function runPaidReplacementSuccess(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
): void {
  const ability = getCapturedReplacementAbility(G, pending);
  if (!ability) return;
  const replacement = ability.actions.find(
    (action) =>
      action.type === 'replacementEffect' &&
      (action.effectType === 'sidelineSourceInstead' ||
        action.effectType === 'sidelineRaidBaseInstead'),
  );
  if (
    replacement?.type !== 'replacementEffect' ||
    !('onSuccess' in replacement) ||
    !replacement.onSuccess
  )
    return;
  queueAbilityInstance(G, {
    ability: {
      ...ability,
      id: `${ability.id}-replacement-success`,
      timing: 'onSidelined',
      conditions: undefined,
      cost: undefined,
      optional: undefined,
      oncePerTurn: undefined,
      namedOPT: undefined,
      actions: replacement.onSuccess.actions,
    },
    sourceCardId: pending.replacement.sourceCardId,
    playerId,
    context: { playerId, triggeringCardId: pending.replacement.sourceCardId },
    costPaid: true,
    preambleChecked: true,
  });
}

export function resumeFailedEnergyReplacement(G: GameState, pending: PendingMoveReplacement) {
  G.pendingPlayCard = undefined;
  return resumeReplayedMove(G, pending.replacement.playerId, pending, 'failedPayment');
}

function resumeReplayedMove(
  G: GameState,
  playerId: string,
  pending: PendingMoveReplacement,
  reason: 'declined' | 'failedPayment',
): ResolutionResult | typeof INVALID_MOVE {
  if (pending.bpChange && G.activeResolution) {
    G.activeResolution.pendingMoveReplacement = undefined;
    return finishMoveReplacement(G, playerId, pending, 0);
  }
  const result = replayOriginalMove(G, pending, reason);
  if (isWaitingResult(result)) return result;
  clearReplayedMovementReplacement(G, pending);
  return finishMoveReplacement(
    G,
    playerId,
    pending,
    result ?? getReplacementResolutionCount(pending),
  );
}

export function declineMoveReplacement(
  G: GameState,
  playerId: string,
  expectedDecision?: ResolutionDecisionToken,
): ResolutionResult | typeof INVALID_MOVE {
  if (G.activeResolution?.pendingMoveReplacement?.lineOverflow)
    return resumeOverflowChoice(G, playerId, expectedDecision);
  if (G.activeResolution?.pendingMoveReplacement?.sidelineCost)
    return resumeSidelineCost(G, playerId, expectedDecision);
  const pending = getDeclinedMovementReplacement(G, playerId, expectedDecision);
  if (!pending) return INVALID_MOVE;
  return resumeReplayedMove(G, playerId, pending, 'declined');
}
