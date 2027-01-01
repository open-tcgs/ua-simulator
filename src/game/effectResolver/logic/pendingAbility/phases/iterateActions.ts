import { hasSufficientTargetCandidates } from '../../confirmAbilityTargets/targetSelectionPreflight';
import {
  initializeCompletedActionResult,
  initializeSavedActionResult,
} from '../../../../actions/saveActionResult';
import { CardInstance, EffectAction, GameState, PendingAbility } from '@core-types';
import { ResolutionResult, TriggerContext } from '../../../types';
import { finishCurrentAndTryNext } from '../utils';
import {
  conditionsMet,
  getValidTargetsForAction,
  matchesRestrictions,
  findCardContainer,
  getEffectiveCount,
} from '../../../queries';
import { moveCard } from '../../../mutators/moveCard';
import { recordPublicRevealBatch } from '../../../mutators/recordPublicReveal';
import { executeActions } from '../../../execute';
import { prepareTargetEffect } from '../../../queries/conditionalTargetEffect';
import { compare } from '../../../compare';
import { isInteractiveAction } from '../../interactiveActions';
import { prepareEnergyComparison } from '../../../conditions/revealedEnergyComparison';
import { reviseResolutionDecision } from '../../resolutionDecision';
import { resolveDestinationTargetId } from '../../../queries/resolveDestinationTargetId';
import { keepsInitialSelectionPrompt } from '../../../queries/targetSelectionMinimum';
import {
  getUnderMoveSelectionBounds,
  isUnderMoveChoice,
} from '../../../queries/resolveUnderMoveTargets';
import { hasActionField } from '../../../queries/actionLike';
import { getDeckWindowDecisionOwnerId, getDeckWindowOwnerId } from '../../../deckWindow/ownership';
import { getMoveLookedCardsCandidateIds } from '../../../deckWindow/moveLookedCardsCandidates';
import { prepareBpReference, prepareBpReferenceConditions } from '../../bpReference';
import { handleCheckPendingPlay } from './checkPendingPlay';
import { isLifeRaidAbility } from '../../abilityMoves/raid/raidDecision';
import { getLegalRaidTargetIds } from '../../abilityMoves/raid/orchestrateRaidTarget';

function meetsActionCount(action: EffectAction, runningCount: number): boolean {
  return (
    !action.executeIfCount ||
    compare(runningCount, action.executeIfCount.operator, action.executeIfCount.value)
  );
}

function getMoveLookedCardsTargets(
  G: GameState,
  action: EffectAction,
  activePlayerId: string,
): {
  validTargets: string[];
  revealedCards: CardInstance[];
} {
  if (action.type !== 'moveLookedCards' || !action.lookId) {
    return { validTargets: [], revealedCards: [] };
  }

  const activeResolution = G.activeResolution;
  const deckWindow = activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return { validTargets: [], revealedCards: [] };
  }

  const validTargets = getMoveLookedCardsCandidateIds(G, activeResolution, action, activePlayerId);

  return { validTargets, revealedCards: [] };
}

function getPlayLookedCardsTargets(
  G: GameState,
  action: EffectAction,
  activePlayerId: string,
  sourceCardId: string,
): {
  validTargets: string[];
  revealedCards: CardInstance[];
} {
  if (action.type !== 'playLookedCards' || !action.lookId) {
    return { validTargets: [], revealedCards: [] };
  }

  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return { validTargets: [], revealedCards: [] };
  }

  if (action.holdForDisposition && deckWindow.heldCardId) {
    return { validTargets: [deckWindow.heldCardId], revealedCards: [] };
  }

  const validTargets = action.restrictions
    ? deckWindow.cards
        .filter((card) =>
          matchesRestrictions(card, action.restrictions, {
            G,
            playerId: activePlayerId,
            sourceCardId,
            skipProtectionCheck: true,
          }),
        )
        .map((card) => card.gameCardId)
    : deckWindow.cards.map((card) => card.gameCardId);

  return { validTargets, revealedCards: [] };
}

function getDeckWindowTargets(
  G: GameState,
  action: Extract<
    EffectAction,
    { type: 'placeRemainingLookedCards' | 'chooseLookedCardsDestination' }
  >,
): {
  validTargets: string[];
  revealedCards: CardInstance[];
} {
  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return { validTargets: [], revealedCards: [] };
  }

  const selectedOnly = action.type === 'chooseLookedCardsDestination' && action.selectedOnly;
  return {
    validTargets: selectedOnly
      ? deckWindow.selectedCardIds
      : deckWindow.cards.map((card) => card.gameCardId),
    revealedCards: [],
  };
}

function isDeckInteractionAction(action: EffectAction): boolean {
  return (
    action.type === 'moveLookedCards' ||
    action.type === 'playLookedCards' ||
    action.type === 'placeRemainingLookedCards' ||
    action.type === 'chooseLookedCardsDestination'
  );
}

function getInteractiveTargets(
  G: GameState,
  action: EffectAction,
  activePlayerId: string,
  sourceCardId: string,
  context?: TriggerContext,
): { validTargets: string[]; revealedCards: CardInstance[] } {
  if (action.type === 'moveLookedCards') {
    return getMoveLookedCardsTargets(G, action, activePlayerId);
  }

  if (action.type === 'playLookedCards') {
    return getPlayLookedCardsTargets(G, action, activePlayerId, sourceCardId);
  }

  if (
    action.type === 'placeRemainingLookedCards' ||
    action.type === 'chooseLookedCardsDestination'
  ) {
    return getDeckWindowTargets(G, action);
  }

  const candidates = getValidTargetsForAction(G, action, activePlayerId, sourceCardId, context);
  return {
    validTargets: filterLifeRaidTargets(G, action, activePlayerId, sourceCardId, candidates),
    revealedCards: [],
  };
}

function filterLifeRaidTargets(
  G: GameState,
  action: EffectAction,
  playerId: string,
  sourceCardId: string,
  candidates: string[],
): string[] {
  if (action.type !== 'raid' || !isLifeRaidAbility(G.activeResolution?.ability)) return candidates;
  const legal = new Set(getLegalRaidTargetIds(G, playerId, sourceCardId));
  return candidates.filter((id) => legal.has(id));
}

function showsEmptySearchSelection(action: EffectAction): boolean {
  return action.type === 'searchZone' && action.showEmptySelection === true;
}

function getSelectionSkipOverride(
  action: EffectAction,
  validTargets: string[],
): boolean | undefined {
  if (showsEmptySearchSelection(action)) return false;
  if (action.type === 'reveal' && action.restrictions?.minSelection === 0) {
    return action.source === 'triggeringDeparture' && validTargets.length === 0;
  }
  return undefined;
}

function shouldSkipInteractiveAction(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  validTargets: string[],
): boolean {
  if (isUnderMoveChoice(action)) {
    const bounds = getUnderMoveSelectionBounds(G, action, pending, validTargets.length);
    if (!bounds?.maxSelection) return true;
  }
  if (G.activeResolution?.actionIndex === 0 && keepsInitialSelectionPrompt(pending)) {
    return false;
  }
  return (
    getSelectionSkipOverride(action, validTargets) ??
    !hasSufficientTargetCandidates(G, action, pending, validTargets)
  );
}

type AutoResolvedSingleTargetAction = Extract<EffectAction, { type: 'playCard' }>;

function shouldAutoResolveSingleTargetAction(
  action: EffectAction,
  validTargets: string[],
): action is AutoResolvedSingleTargetAction {
  return (
    action.type === 'playCard' &&
    validTargets.length === 1 &&
    action.target === 'choice' &&
    action.minSelection !== 0 &&
    action.restrictions?.minSelection !== 0 &&
    action.restrictions?.cardId === 'lastMovedCard'
  );
}

function getSkippedInteractiveActionCount(_action: EffectAction): number {
  return 0;
}

function initializeSkippedResults(G: GameState, action: EffectAction): void {
  if (action.type === 'switchState') return initializeSavedActionResult(G, action.saveRestedAs);
  if (action.type === 'sideline' || action.type === 'moveToZone') {
    initializeSavedActionResult(G, action.saveRaidBaseAs);
  }
  if (action.type === 'sideline') {
    initializeCompletedActionResult(G, action.saveResultAs, 'sideline');
  } else if (
    action.type === 'placeUnder' ||
    isUnderMoveChoice(action) ||
    (action.type === 'reveal' && (action.keepHidden || action.source === 'triggeringDeparture'))
  ) {
    initializeSavedActionResult(G, action.saveResultAs);
  }
}

function handleSkippedInteractiveAction(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
): ResolutionResult | number {
  const interrupt = handleFailedMandatoryTrigger(
    G,
    action,
    pending.sourceCardId,
    pending.defaultDestinationZone,
  );
  if (interrupt) {
    return interrupt;
  }

  initializeSkippedResults(G, action);
  G.activeResolution!.actionIndex!++;
  if (G.activeResolution) {
    G.activeResolution.lastActionResultCount = 0;
  }
  return getSkippedInteractiveActionCount(action);
}

function autoResolveSingleTargetAction(
  G: GameState,
  action: AutoResolvedSingleTargetAction,
  pending: PendingAbility,
  activePlayerId: string,
  runningCount: number,
  validTargets: string[],
): ResolutionResult | number {
  return processNonInteractiveAction(
    G,
    { ...action, chosenTargets: [validTargets[0]] },
    pending,
    activePlayerId,
    runningCount,
  );
}

function getChoicePlayerId(G: GameState, activePlayerId: string, action: EffectAction): string {
  if (isDeckInteractionAction(action)) {
    return getDeckWindowDecisionOwnerId(G, activePlayerId);
  }

  if (!hasActionField(action, 'target') || action.target !== 'opponentDecision') {
    return activePlayerId;
  }

  return G.playerId === activePlayerId ? G.playerTwoId! : G.playerId!;
}

function getInteractiveStage(action: EffectAction): 'orderDeckCards' | 'pickAbilityTarget' {
  return isDeckInteractionAction(action) ? 'orderDeckCards' : 'pickAbilityTarget';
}

/**
 * Enforces destination for failed mandatory triggers.
 */
function handleFailedMandatoryTrigger(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  defaultDestination?: string,
): ResolutionResult | void {
  if ((action.type === 'raid' || action.type === 'playCard') && action.target === 'self') {
    const source = findCardContainer(G, sourceCardId);
    if (source && ['life', 'deck', 'revealed'].includes(source.zone)) {
      return moveCard(G, sourceCardId, defaultDestination || 'hand');
    }
  }
}

function getInitialInteractiveTargets(action: EffectAction, validTargets: string[]): string[] {
  if (action.type === 'lineMove' && action.simultaneous) return [...validTargets];
  return action.type === 'lineMove' &&
    (action.target === 'opponentDecision' || action.target === 'choice') &&
    action.restrictions?.savedResultKey &&
    action.restrictions.minSelection === 1 &&
    validTargets.length === 1
    ? [...validTargets]
    : [];
}

/** Prepares the active resolution state for an interactive action. */
function prepareResolutionState(
  G: GameState,
  pending: PendingAbility,
  action: EffectAction,
  validTargets: string[],
  revealedCards: CardInstance[],
  runningCount: number,
) {
  const { ability } = pending;
  const placeUnderTargetDestinationId =
    action.type === 'placeUnder' && action.destinationTarget
      ? resolveDestinationTargetId(
          G.activeResolution,
          action.destinationTarget,
          pending.sourceCardId,
        )
      : undefined;

  G.activeResolution = {
    ...G.activeResolution!,
    phase: 'ITERATING_ACTIONS',
    ability,
    validTargets,
    revealedCards,
    lastActionResultCount: runningCount,
    targets: getInitialInteractiveTargets(action, validTargets),
    pendingActions: ability.actions.slice(G.activeResolution!.actionIndex! + 1),
    remainingCardsPosition:
      hasActionField(action, 'remainingCardsPosition') &&
      (action.remainingCardsPosition === 'top' || action.remainingCardsPosition === 'bottom')
        ? action.remainingCardsPosition
        : undefined,
    placeUnderTargetDestinationId,
    resolutionDecision: reviseResolutionDecision(G.activeResolution?.resolutionDecision),
  };
}

/**
 * Processes an interactive action, calculating targets and preparing the resolution state.
 * Returns a ResolutionResult if input is required, or void if it should continue (e.g. no targets).
 */
function processInteractiveAction(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  activePlayerId: string,
  runningCount: number,
): ResolutionResult | number | void {
  const { sourceCardId } = pending;
  const { validTargets, revealedCards } = getInteractiveTargets(
    G,
    action,
    activePlayerId,
    sourceCardId,
    pending.context,
  );

  if (action.type === 'placeRemainingLookedCards' && validTargets.length === 0) {
    return processNonInteractiveAction(G, action, pending, activePlayerId, runningCount);
  }

  if (shouldSkipInteractiveAction(G, action, pending, validTargets)) {
    return handleSkippedInteractiveAction(G, action, pending);
  }

  if (shouldAutoResolveSingleTargetAction(action, validTargets)) {
    return autoResolveSingleTargetAction(
      G,
      action,
      pending,
      activePlayerId,
      runningCount,
      validTargets,
    );
  }

  prepareResolutionState(G, pending, action, validTargets, revealedCards, runningCount);
  revealSelectedDeckWindowCards(G, action, pending, activePlayerId);
  return {
    status: 'WAITING_FOR_INPUT',
    stage: getInteractiveStage(action),
    playerId: getChoicePlayerId(G, activePlayerId, action),
  };
}

function revealSelectedDeckWindowCards(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  activePlayerId: string,
) {
  if (action.type !== 'chooseLookedCardsDestination' || !action.selectedOnly) return;
  const window = G.activeResolution?.deckWindows?.[action.lookId];
  if (window?.visibility !== 'look') return;
  recordPublicRevealBatch(G, window.selectedCardIds, getDeckWindowOwnerId(window, activePlayerId), {
    sourceCardId: pending.sourceCardId,
    reason: 'revealEffect',
    deckWindow: { lookId: action.lookId, cards: window.selectedCards },
    from: window.sourceZone,
    turnPlayerId: pending.context?.turnPlayerId,
  });
}

/**
 * Processes a non-interactive action, executing it and checking for interrupts.
 * Returns a ResolutionResult if an interrupt occurs (e.g. revealed cards), or the new running count.
 */
function processNonInteractiveAction(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  activePlayerId: string,
  runningCount: number,
): ResolutionResult | number {
  const activeResolutionBefore = G.activeResolution;
  const actionIndexBefore = activeResolutionBefore?.actionIndex;
  if (G.activeResolution) {
    G.activeResolution.lastActionResultCount = runningCount;
  }

  const result = executeActions(
    G,
    [action],
    pending.sourceCardId,
    activePlayerId,
    runningCount,
    pending.context,
  );

  if (typeof result === 'object' && 'status' in result) {
    return result;
  }

  const nextCount = result as number;
  advanceActionIndexIfUnchanged(G, activeResolutionBefore, actionIndexBefore);
  const placementResult = resolveQueuedPlacement(G, activePlayerId, nextCount);
  if (placementResult !== undefined) return placementResult;

  if (G.activeResolution?.revealedCards && G.activeResolution.revealedCards.length > 0) {
    if (G.activeResolution) {
      G.activeResolution.lastActionResultCount = nextCount;
    }
    return { status: 'WAITING_FOR_INPUT', stage: 'orderDeckCards', playerId: activePlayerId };
  }

  return nextCount;
}

function resolveQueuedPlacement(
  G: GameState,
  playerId: string,
  nextCount: number,
): ResolutionResult | number | undefined {
  if (!G.pendingPlayCard) return;
  if (G.activeResolution) G.activeResolution.lastActionResultCount = nextCount;
  const interrupt = handleCheckPendingPlay(G, playerId);
  return interrupt ?? G.activeResolution?.lastActionResultCount ?? nextCount;
}

function advanceActionIndexIfUnchanged(
  G: GameState,
  activeResolutionBefore: GameState['activeResolution'],
  actionIndexBefore: number | undefined,
) {
  const activeResolutionAfter = G.activeResolution;
  if (
    !activeResolutionAfter ||
    activeResolutionAfter !== activeResolutionBefore ||
    activeResolutionAfter.actionIndex !== actionIndexBefore
  ) {
    return;
  }

  activeResolutionAfter.actionIndex = (activeResolutionAfter.actionIndex ?? 0) + 1;
}

/**
 * Checks for a reveal interrupt (deck ordering).
 */
function checkForRevealInterrupt(
  G: GameState,
  activePlayerId: string,
  count: number,
): ResolutionResult | void {
  if (G.activeResolution?.revealedCards && G.activeResolution.revealedCards.length > 0) {
    if (G.activeResolution) {
      G.activeResolution.lastActionResultCount = count;
    }
    return { status: 'WAITING_FOR_INPUT', stage: 'orderDeckCards', playerId: activePlayerId };
  }
}

function isSelfResolvingPlayAction(action: EffectAction): boolean {
  if (action.type !== 'playCard') return false;
  if (action.target === 'self') return true;
  return (
    action.target === 'savedResult' &&
    action.maxSelection === undefined &&
    action.minSelection === undefined
  );
}

export function returnToChoiceAfterPreChoiceActions(
  G: GameState,
  pending: PendingAbility,
  runningCount: number,
): boolean {
  const active = G.activeResolution;
  if (
    !active?.executingPreChoiceActions ||
    active.selectedChoiceId ||
    !pending.ability.choices?.length
  ) {
    return false;
  }

  active.phase = 'CHOOSING_BRANCH';
  active.executingPreChoiceActions = false;
  active.preChoiceActionsComplete = true;
  active.actionIndex = 0;
  active.pendingActions = [];
  active.targets = [];
  active.validTargets = undefined;
  active.lastActionResultCount = runningCount;
  active.ability = pending.ability;
  return true;
}

function shouldTreatAsInteractive(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  if (action.type === 'declareAffinity' || (action.type === 'draw' && action.drawChoice))
    return false;
  if (action.type === 'raid' && action.target === undefined) return false;

  return (
    isInteractiveAction(action) &&
    !isSelfResolvingPlayAction(action) &&
    (isUnderMoveChoice(action) ||
      getEffectiveCount(G, action, pending.sourceCardId, activePlayerId) !== 'all')
  );
}

function prepareConditionReferences(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  playerId: string,
): ResolutionResult | undefined {
  const ordinaryConditions = action.conditions?.filter(
    (condition) =>
      condition.type !== 'revealedEnergyComparison' &&
      ((condition.type !== 'bpMin' && condition.type !== 'lastMovedCardMatch') ||
        !condition.savedBpReferenceKey),
  );
  if (
    !conditionsMet(
      G,
      { conditions: ordinaryConditions },
      pending.sourceCardId,
      playerId,
      pending.context,
    )
  )
    return;
  for (const condition of action.conditions ?? []) {
    if (condition.type !== 'revealedEnergyComparison') continue;
    const decision = prepareEnergyComparison(G, condition);
    if (decision) return decision;
  }
  return prepareBpReferenceConditions(G, action, playerId);
}

function executeIterationAction(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  playerId: string,
  runningCount: number,
): ResolutionResult | number {
  if (shouldTreatAsInteractive(G, action, pending, playerId)) {
    return processInteractiveAction(G, action, pending, playerId, runningCount) ?? 0;
  }
  return processNonInteractiveAction(G, action, pending, playerId, runningCount);
}

/**
 * Executes a single step in the action iteration loop.
 * Returns a ResolutionResult if resolution pauses, or the updated running count if it continues.
 */
function runActionIteration(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  runningCount: number,
): ResolutionResult | number {
  if (G.activeResolution!.actionIndex === undefined) {
    G.activeResolution!.actionIndex = 0;
  }

  while (G.activeResolution && G.activeResolution.actionIndex < pending.ability.actions.length) {
    const action = prepareTargetEffect(G, pending, G.activeResolution.actionIndex, activePlayerId);
    if (!meetsActionCount(action, runningCount)) {
      G.activeResolution.actionIndex++;
      continue;
    }
    const conditionReferenceDecision = prepareConditionReferences(
      G,
      action,
      pending,
      activePlayerId,
    );
    if (conditionReferenceDecision) return conditionReferenceDecision;
    if (!conditionsMet(G, action, pending.sourceCardId, activePlayerId, pending.context)) {
      if (showsEmptySearchSelection(action)) {
        prepareResolutionState(G, pending, action, [], [], runningCount);
        return {
          status: 'WAITING_FOR_INPUT',
          stage: 'pickAbilityTarget',
          playerId: activePlayerId,
        };
      }
      G.activeResolution.actionIndex++;
      continue;
    }

    const referenceDecision = prepareBpReference(G, action, activePlayerId);
    if (referenceDecision) return referenceDecision;
    const result = executeIterationAction(G, action, pending, activePlayerId, runningCount);
    if (typeof result === 'object') return result;
    runningCount = result;
  }

  return runningCount;
}

/**
 * Phase: ITERATING_ACTIONS
 * Executes the individual actions within an ability.
 */
export function handleIteratingActions(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
): ResolutionResult | void {
  if (!G.activeResolution) return;

  const interrupt = checkForRevealInterrupt(G, activePlayerId, currentCount);
  if (interrupt) return interrupt;

  const result = runActionIteration(G, pending, activePlayerId, currentCount);

  if (typeof result === 'object') return result;
  if (!G.activeResolution) {
    if (G.pendingAbilities[0] === pending) {
      finishCurrentAndTryNext(G, activePlayerId);
    }
    return;
  }

  if (returnToChoiceAfterPreChoiceActions(G, pending, result)) return;

  finishCurrentAndTryNext(G, activePlayerId);
}
