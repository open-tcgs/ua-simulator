import { moves as mainMoves } from '../moves/main';
import { moves as raidMoves } from '../moves/raid';
import { setTurnPhase } from '../turnPhase';
import { GameState, INVALID_MOVE, Ctx, Events } from '../../types';
import {
  ResolutionResult,
  resolvePendingAbilityQueue,
  commitTriggers,
  EffectResolver,
  triggerAbilities,
  isResolutionResult,
} from '../effectResolver';
import { logger } from '@engine/utils';
import { getResolverPlayerId } from './resolverOwner';
import {
  finalizeEndTurn,
  finishEndTurnAfterMaintenance,
  getOptionalReadyCardIds,
  prepareEndTurnMaintenance,
  queueHandLimitResolution,
  queueOptionalReadyChoice,
} from '../moves/end';
import { findCardById, findCardContainer } from '../effectResolver/queries';
import {
  canOfferOptionalReadyAtEndPhase,
  releaseTargetOwnersNextAttackPhaseRestrictions,
  consumeMaintenanceReadyStep,
} from '../effectResolver/automaticReady';
import { moves as combatMoves } from '../moves/combat';
import { drawAtTurnStart } from '../moves/start';
import { commitReadyTransition } from '../effectResolver/mutators/commitReadyTransition';
import { beginAttackPhaseEnd } from '../moves/attackPhaseEnd';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import type { MainPhaseEndPostResolutionAction } from '../../types/gameState/lifecycle/postResolutionAction';
import type { FlatRaidUndoApi } from '../flatRaidUndo';

export type ResolutionReturnStage = 'main' | 'combat' | 'end';

function setStageOwners(G: GameState, events: Events, stage: 'main' | 'combat' | 'end') {
  G.stage = stage;
  events.setActivePlayers({ currentPlayer: stage, others: 'idle' });
}

function getPostResolutionReturnStage(
  action: GameState['postResolutionAction'],
): ResolutionReturnStage | undefined {
  switch (action?.type) {
    case 'mainPhaseEnd':
      return 'combat';
    case 'mainPhaseStart':
    case 'startReady':
    case 'openDrawWindow':
      return 'main';
    case 'endTurn':
    case 'attackPhaseEnd':
      return 'end';
    default:
      return undefined;
  }
}

export function getResolutionReturnStage(G: GameState): ResolutionReturnStage {
  const postResolutionStage = getPostResolutionReturnStage(G.postResolutionAction);
  if (postResolutionStage) return postResolutionStage;
  if (G.stage === 'end') return 'end';

  if (
    ['combat', 'block'].includes(String(G.stage)) ||
    G.combatState.attackerId !== null ||
    G.combatState.attackerIndex !== null ||
    G.combatState.phase !== 'ATTACK_DECLARATION'
  ) {
    return 'combat';
  }

  return 'main';
}

function handleCombatReturn(
  G: GameState,
  events: Events,
  ctx: Ctx,
  returnStage: ResolutionReturnStage,
) {
  const phase = G.combatState?.phase;
  const hasPending = G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0;

  // Resume the combat FSM until it fully drains, including COMBAT_END cleanup.
  const shouldResumeFSM = phase !== undefined && phase !== 'ATTACK_DECLARATION' && !hasPending;

  if (shouldResumeFSM) {
    const attackerId = G.combatState?.attackerId ?? ctx.currentPlayer;
    const result = EffectResolver.resolveCombatState(G, { playerId: attackerId });
    handleResolutionResult({ G, events, ctx, result, returnStage });
    return;
  }

  setStageOwners(G, events, 'combat');
}

export function returnToPreviousStage(
  G: GameState,
  events: Events,
  ctx: Ctx,
  returnStage: ResolutionReturnStage,
) {
  if (returnStage === 'combat') {
    handleCombatReturn(G, events, ctx, returnStage);
    return;
  }

  if (returnStage === 'end') {
    setStageOwners(G, events, 'end');
    return;
  }

  setStageOwners(G, events, 'main');
}

export type StageMoveContext = {
  G: GameState;
  events: Events;
  ctx: Ctx;
  flatRaidUndo?: FlatRaidUndoApi;
};

type StageResolutionContext = StageMoveContext & {
  returnStage?: ResolutionReturnStage;
};

function handlePostCompletionTriggers(context: StageResolutionContext): boolean {
  return !!context.G.triggerBuffer?.length && drainStageAbilityWork(context);
}

function drainStageAbilityWork(context: StageResolutionContext): boolean {
  const { G, events, ctx } = context;
  if (G.triggerBuffer.length === 0 && G.pendingAbilities.length === 0) return false;

  const resolverPlayerId = getResolverPlayerId(G, ctx);
  const ctResult = commitTriggers(G, resolverPlayerId);
  if (ctResult?.needsOrdering) {
    G.stage = 'orderTriggers';
    events.setActivePlayers({
      value: { [ctResult.orderingPlayerId || resolverPlayerId]: 'orderTriggers' },
    });
    return true;
  }
  if (G.pendingAbilities.length > 0) {
    const nextRes = resolvePendingAbilityQueue(G, resolverPlayerId);
    handleResolutionResult({ ...context, result: nextRes });
    return true;
  }
  return false;
}

export function handleResolutionResult({
  G,
  events,
  ctx,
  flatRaidUndo,
  result,
  returnStage = getResolutionReturnStage(G),
}: StageResolutionContext & { result: ResolutionResult }) {
  if (result.status === 'WAITING_FOR_INPUT' && result.stage) {
    G.stage = result.stage;
    events.setActivePlayers({
      value: { [result.playerId]: result.stage },
      moveLimit: result.stage === 'block' ? 1 : undefined,
    });
    return;
  }

  if (result.status === 'COMPLETE') {
    if (handlePostCompletionTriggers({ G, events, ctx, flatRaidUndo, returnStage })) {
      return;
    }
    if (continuePostResolutionAction(G, events, ctx, flatRaidUndo)) {
      return;
    }
    returnToPreviousStage(G, events, ctx, returnStage);
  }
}

function getEndTurnTriggerTiming(action: GameState['postResolutionAction']) {
  if (!action || action.type !== 'endTurn') return undefined;
  if (action.status === 'pending') return 'onEndTurnPhaseStart' as const;
  if (action.status === 'resolvingOnEndTurnPhaseStart') return 'onTurnEnd' as const;
  return undefined;
}

function hasPendingTriggerResolution(G: GameState, result: unknown) {
  return Boolean(result) || G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0;
}

function resolveEndTurnTriggerWindow(G: GameState, events: Events, ctx: Ctx): boolean {
  const action = G.postResolutionAction;
  const timing = getEndTurnTriggerTiming(action);
  if (!action || action.type !== 'endTurn' || !timing) return false;

  action.status =
    timing === 'onEndTurnPhaseStart' ? 'resolvingOnEndTurnPhaseStart' : 'resolvingOnTurnEnd';
  const result = triggerAbilities(G, timing, { playerId: action.playerId });

  if (hasPendingTriggerResolution(G, result)) {
    commitTriggers(G, action.playerId);
    const resolution = resolvePendingAbilityQueue(G, action.playerId);
    handleResolutionResult({ G, events, ctx, result: resolution, returnStage: 'end' });
    return true;
  }

  return timing === 'onEndTurnPhaseStart' && continuePostResolutionAction(G, events, ctx);
}

function completeActiveReadyChoice(
  G: GameState,
  action: Extract<NonNullable<GameState['postResolutionAction']>, { type: 'endTurn' }>,
) {
  const readyChoices = action.resolvingReadyChoices!;
  const selectedCard = readyChoices.activeCardId
    ? findCardById(G, readyChoices.activeCardId)
    : undefined;
  if (
    selectedCard?.restForDuration === 1 &&
    (readyChoices.decision === 'ready' ||
      !canOfferOptionalReadyAtEndPhase(G, selectedCard, action.playerId)) &&
    consumeMaintenanceReadyStep(G, selectedCard, action.playerId, 'end')
  ) {
    commitReadyTransition(G, selectedCard, 0);
  }
  readyChoices.cursor += 1;
  readyChoices.activeCardId = undefined;
}

function queueReadyChoiceAtCursor(
  G: GameState,
  events: Events,
  ctx: Ctx,
  action: Extract<NonNullable<GameState['postResolutionAction']>, { type: 'endTurn' }>,
) {
  const readyChoices = action.resolvingReadyChoices!;
  const cardId = readyChoices.cardIds[readyChoices.cursor];
  const card = cardId ? findCardById(G, cardId) : undefined;
  const container = cardId ? findCardContainer(G, cardId) : null;
  if (!card || !container || !['frontLine', 'energyLine'].includes(container.zone)) {
    readyChoices.cursor += 1;
    return false;
  }
  if (!canOfferOptionalReadyAtEndPhase(G, card, action.playerId)) {
    if (
      card.restForDuration === 1 &&
      consumeMaintenanceReadyStep(G, card, action.playerId, 'end')
    ) {
      commitReadyTransition(G, card, 0);
    }
    readyChoices.cursor += 1;
    return false;
  }
  readyChoices.activeCardId = cardId;
  readyChoices.decision = undefined;
  queueOptionalReadyChoice(G, action.playerId, cardId);
  const resolution = resolvePendingAbilityQueue(G, action.playerId);
  handleResolutionResult({ G, events, ctx, result: resolution, returnStage: 'end' });
  return true;
}

function resolveNextReadyChoice(G: GameState, events: Events, ctx: Ctx): boolean {
  const action = G.postResolutionAction;
  if (!action || action.type !== 'endTurn' || !action.resolvingReadyChoices) return false;
  if (action.resolvingReadyChoices.activeCardId) completeActiveReadyChoice(G, action);
  if (drainStageAbilityWork({ G, events, ctx, returnStage: 'end' })) return true;

  while (action.resolvingReadyChoices.cursor < action.resolvingReadyChoices.cardIds.length) {
    if (queueReadyChoiceAtCursor(G, events, ctx, action)) return true;
    if (drainStageAbilityWork({ G, events, ctx, returnStage: 'end' })) return true;
  }
  action.resolvingReadyChoices = undefined;
  action.status = 'pending';
  return false;
}

type MainPhaseStartAction = Extract<GameState['postResolutionAction'], { type: 'mainPhaseStart' }>;

function runDeferredMainAction(
  G: GameState,
  events: Events,
  ctx: Ctx,
  action: MainPhaseStartAction,
  flatRaidUndo?: FlatRaidUndoApi,
): void {
  const next = action.next;
  if (next?.type === 'play') {
    const play = (state: GameState) => {
      executeAndResolve(
        { G: state, ctx, events },
        () => mainMoves.playToLine(state, action.playerId, next.cardId, next.line),
        'main',
      );
    };
    if (flatRaidUndo) flatRaidUndo.resumePlay(G, action.playerId, next.cardId, next.line, play);
    else play(G);
  } else if (next?.type === 'raid') {
    executeAndResolve(
      { G, ctx, events },
      () => raidMoves.raidCard(G, action.playerId, next),
      'main',
    );
  } else if (next?.type === 'activateMain') {
    executeAndResolve(
      { G, ctx, events },
      () => mainMoves.activateMainAbility(G, action.playerId, next.cardId, next.abilityId),
      'main',
    );
  } else if (next?.type === 'endMain') {
    executeAndResolve(
      { G, ctx, events },
      () => mainMoves.endMain(G, action.playerId, next.next),
      'combat',
    );
  }
}

function continueMainPhaseEntry(
  G: GameState,
  events: Events,
  ctx: Ctx,
  action: MainPhaseStartAction,
  flatRaidUndo?: FlatRaidUndoApi,
): boolean {
  if (action.status === 'pending') {
    action.status = 'resolving';
    triggerAbilities(G, 'onMainPhaseStart', {
      playerId: action.playerId,
      turnPlayerId: action.playerId,
    });
  }

  if (drainStageAbilityWork({ G, events, ctx, flatRaidUndo, returnStage: 'main' })) return true;

  G.postResolutionAction = undefined;
  setStageOwners(G, events, 'main');
  runDeferredMainAction(G, events, ctx, action, flatRaidUndo);
  return true;
}

function continueNonEndPostResolutionAction(
  G: GameState,
  events: Events,
  action: NonNullable<GameState['postResolutionAction']>,
  ctx: Ctx,
  flatRaidUndo?: FlatRaidUndoApi,
): boolean {
  if (action.type === 'startReady' || action.type === 'openDrawWindow') {
    if (action.type === 'startReady') {
      drawAtTurnStart(G, action.playerId, ctx.turn);
      if (action.legacyReplay) {
        G.stage = 'main';
        const main: MainPhaseStartAction = {
          type: 'mainPhaseStart',
          playerId: action.playerId,
          status: 'pending',
        };
        G.postResolutionAction = main;
        return continueMainPhaseEntry(G, events, ctx, main, flatRaidUndo);
      }
    }
    setTurnPhase(G, 'draw');
    G.postResolutionAction = undefined;
    setStageOwners(G, events, 'main');
    return true;
  }
  if (action.type === 'mainPhaseStart')
    return continueMainPhaseEntry(G, events, ctx, action, flatRaidUndo);
  if (action.type === 'mainPhaseEnd') return continueAttackPhaseEntry(G, events, ctx, action);
  if (action.type === 'attackPhaseEnd') {
    releaseTargetOwnersNextAttackPhaseRestrictions(G, action.playerId);
    setTurnPhase(G, 'end');
    G.postResolutionAction = undefined;
  }
  return false;
}

function continueAttackPhaseEntry(
  G: GameState,
  events: Events,
  ctx: Ctx,
  action: MainPhaseEndPostResolutionAction,
): boolean {
  if (action.status === 'pendingAttackPhaseStart') {
    action.status = 'resolvingAttackPhaseStart';
    setTurnPhase(G, 'attack');
    G.stage = 'combat';
    const phaseEntry = {
      playerId: action.playerId,
      turnPlayerId: action.playerId,
      phase: 'attack',
    } as const;
    triggerAbilities(G, 'onAttackPhaseStart', phaseEntry, [], true);
    triggerAbilities(G, 'onOpponentAttackPhaseStart', phaseEntry, [], true);
    if (handlePostCompletionTriggers({ G, events, ctx, returnStage: 'combat' })) return true;
  }

  G.postResolutionAction = undefined;
  const next = action.next;
  if (next?.type === 'endTurn') {
    return finishAttackPhaseAfterEntry(G, events, ctx, action.playerId, next);
  }
  if (next?.type === 'attack') {
    const index = getPlayerField(G, action.playerId)[next.zone].findIndex(
      (card) => card?.gameCardId === next.cardId,
    );
    const result = combatMoves.startAttack(G, index, action.playerId, next.zone, next.attackType);
    if (isResolutionResult(result)) {
      handleResolutionResult({ G, events, ctx, result, returnStage: 'combat' });
      return true;
    }
  }
  setStageOwners(G, events, 'combat');
  return true;
}

function finishAttackPhaseAfterEntry(
  G: GameState,
  events: Events,
  ctx: Ctx,
  playerId: string,
  next: Extract<MainPhaseEndPostResolutionAction['next'], { type: 'endTurn' }>,
): boolean {
  beginAttackPhaseEnd(G, playerId, next);
  if (drainStageAbilityWork({ G, events, ctx, returnStage: 'end' })) return true;
  return continuePostResolutionAction(G, events, ctx);
}

function continuePendingHandLimit(
  G: GameState,
  events: Events,
  ctx: Ctx,
  playerId: string,
): boolean {
  if (queueHandLimitResolution(G, playerId)) {
    const resolution = resolvePendingAbilityQueue(G, playerId);
    handleResolutionResult({ G, events, ctx, result: resolution, returnStage: 'end' });
    return true;
  }
  G.postResolutionAction = undefined;
  events.endTurn();
  return true;
}

function startReadyChoiceSequence(G: GameState, events: Events, ctx: Ctx, playerId: string) {
  const action = G.postResolutionAction;
  if (!action || action.type !== 'endTurn') return false;
  const cardIds = getOptionalReadyCardIds(G, playerId);
  prepareEndTurnMaintenance(G, playerId, new Set(cardIds));
  action.readyMaintenanceComplete = true;
  if (cardIds.length === 0) return drainStageAbilityWork({ G, events, ctx, returnStage: 'end' });
  action.status = 'resolvingReadyChoices';
  action.resolvingReadyChoices = { cardIds, cursor: 0 };
  return resolveNextReadyChoice(G, events, ctx);
}

function finishEndTurnContinuation(G: GameState, events: Events, ctx: Ctx): boolean {
  const action = G.postResolutionAction;
  if (!action || action.type !== 'endTurn') return false;
  G.postResolutionAction = undefined;
  const endTurnResult = action.readyMaintenanceComplete
    ? finishEndTurnAfterMaintenance(G, action.playerId)
    : finalizeEndTurn(G, action.playerId);
  if (endTurnResult.okToEndTurn) {
    events.endTurn();
    return true;
  }
  // Maintenance has already run. Keep that checkpoint through the mandatory
  // discard, then end the turn without applying maintenance a second time.
  G.postResolutionAction = { ...action, handLimitPending: true };
  if (queueHandLimitResolution(G, action.playerId)) {
    const resolution = resolvePendingAbilityQueue(G, action.playerId);
    handleResolutionResult({ G, events, ctx, result: resolution, returnStage: 'end' });
  }
  return true;
}

export function continuePostResolutionAction(
  G: GameState,
  events: Events,
  ctx: Ctx,
  flatRaidUndo?: FlatRaidUndoApi,
): boolean {
  const action = G.postResolutionAction;
  if (!action) return false;
  if (action.type !== 'endTurn')
    return continueNonEndPostResolutionAction(G, events, action, ctx, flatRaidUndo);

  // The selected combat-end timing may have queued nested or interactive work.
  // This function is reached only once that entire queue has drained, so release
  // target-owned rest locks here—after callbacks can observe them and before
  // normal end-turn ready maintenance.
  if (action.status === 'resolvingAttackPhaseEnd') {
    releaseTargetOwnersNextAttackPhaseRestrictions(G, action.playerId);
    setTurnPhase(G, 'end');
    action.status = 'pending';
  }

  if (action.handLimitPending) {
    return continuePendingHandLimit(G, events, ctx, action.playerId);
  }

  if (resolveEndTurnTriggerWindow(G, events, ctx)) return true;

  if (action.status === 'resolvingReadyChoices') {
    if (resolveNextReadyChoice(G, events, ctx)) return true;
  }

  if (!action.readyMaintenanceComplete) {
    if (startReadyChoiceSequence(G, events, ctx, action.playerId)) return true;
  }

  return finishEndTurnContinuation(G, events, ctx);
}

function checkResultStatus(result: unknown): boolean {
  if (result === true) return true;
  if (result && typeof result === 'object') {
    const r = result as {
      pendingInteractive?: boolean;
      pendingAbilities?: boolean;
      abilitiesTriggered?: boolean;
    };
    return !!(r.pendingInteractive || r.pendingAbilities || r.abilitiesTriggered);
  }
  return false;
}

function hasPendingActions(G: GameState, result?: unknown): boolean {
  const hasPending =
    checkResultStatus(result) ||
    (G.pendingAbilities && G.pendingAbilities.length > 0) ||
    (G.triggerBuffer && G.triggerBuffer.length > 0);

  if (hasPending) {
    logger.debug('hasPendingActions: true', {
      result,
      pendingAbilitiesCount: G.pendingAbilities?.length,
      triggerBufferCount: G.triggerBuffer?.length,
    });
  }

  return hasPending;
}

export function executeAndResolve<T>(
  context: StageMoveContext,
  moveFn: () => T,
  returnStage: ResolutionReturnStage = getResolutionReturnStage(context.G),
): typeof INVALID_MOVE | void {
  const { G, ctx, events } = context;
  // Clear stale reveals before starting a new move/resolution chain
  G.publicReveals = [];
  G.lastPublicReveal = undefined;

  const result = moveFn();
  logger.debug('executeAndResolve result:', result);
  if ((result as unknown) === INVALID_MOVE) return INVALID_MOVE;

  if (isResolutionResult(result)) {
    handleResolutionResult({ ...context, result, returnStage });
    return;
  }

  if (hasPendingActions(G, result) && events) {
    const resolverPlayerId = getResolverPlayerId(G, ctx);
    const ctResult = commitTriggers(G, resolverPlayerId);
    if (ctResult?.needsOrdering) {
      handleResolutionResult({
        ...context,
        result: {
          status: 'WAITING_FOR_INPUT',
          stage: 'orderTriggers',
          playerId: ctResult.orderingPlayerId || resolverPlayerId,
        },
        returnStage,
      });
      return;
    }
    const res = resolvePendingAbilityQueue(G, resolverPlayerId);
    handleResolutionResult({ ...context, result: res, returnStage });
  }
}
