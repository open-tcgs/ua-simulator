import { GameState, PendingAbility, ResolutionPhase } from '@core-types';
import { ResolutionResult } from '../../types';
import { logger } from '@engine/utils';
import { cleanupComplete } from './utils';
import { handleCheckPendingPlay } from './phases/checkPendingPlay';
import { handleCheckCost } from './phases/checkCost';
import { handleCheckPreamble } from './phases/checkPreamble';
import { handleAwaitOptionalConfirm } from './phases/awaitOptionalConfirm';
import { handleChooseBranch } from './phases/chooseBranch';
import { handleIteratingActions } from './phases/iterateActions';
import { createResolutionDecision } from '../resolutionDecision';
import { getTurnPlayerId } from '../../queries/getTurnPlayerId';
import { openQueuedPlayTriggerOrder } from '../playTriggerOrdering';
import { finishLethalCombatDamage } from '../combat/finishLethalCombatDamage';

type PhaseHandler = (
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  currentCount: number,
) => ResolutionResult | void;

const phaseHandlers: Partial<Record<ResolutionPhase, PhaseHandler>> = {
  CHECKING_COST: handleCheckCost,
  CHECKING_PREAMBLE: handleCheckPreamble,
  AWAITING_OPTIONAL_CONFIRM: handleAwaitOptionalConfirm,
  CHOOSING_BRANCH: handleChooseBranch,
  ITERATING_ACTIONS: handleIteratingActions,
};

/**
 * Attempts to initialize the active resolution state if none exists.
 * Returns true if resolution is active or was successfully initialized.
 */
function ensureActiveResolution(G: GameState): boolean {
  if (G.activeResolution) return true;
  if (G.pendingAbilities.length === 0) return false;

  const pending = G.pendingAbilities[0];
  G.activeResolution = {
    phase: 'CHECKING_COST',
    sourceCardId: pending.sourceCardId,
    playerId: pending.playerId,
    turnPlayerId: getTurnPlayerId(G, pending.context),
    context: pending.context,
    correlationId: pending.context?.correlationId,
    resolutionDecision: createResolutionDecision(),
  };
  return true;
}

/**
 * Resolves a single tick of the pending ability queue.
 * Returns a ResolutionResult if processing should stop, or 'CONTINUE' to proceed to next step.
 */
function handleActivePhase(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  initialCount: number,
  phase: ResolutionPhase,
): ResolutionResult | 'CONTINUE' {
  const handler = phaseHandlers[phase];
  if (!handler) {
    return handleMissingHandler(G, phase);
  }

  logResolutionSnapshot(G, phase);

  // Fallback to internal state if no explicit count is provided (to preserve across interrupts)
  const count =
    initialCount === 0 && G.activeResolution?.lastActionResultCount !== undefined
      ? G.activeResolution.lastActionResultCount
      : initialCount;

  const result = handler(G, pending, activePlayerId, count);
  return processHandlerResult(result);
}

function resolveSingleStep(
  G: GameState,
  playerId: string,
  initialCount: number,
): ResolutionResult | 'CONTINUE' {
  if (finishLethalCombatDamage(G)) return cleanupComplete(G, playerId);

  if (G.pendingGameEnd) {
    G.pendingAbilities = [];
    G.triggerBuffer = [];
    G.suspendedTriggerBuffer = undefined;
    G.activeResolution = undefined;
    G.pendingPlayCard = undefined;
    return cleanupComplete(G, playerId);
  }

  // 1. Interrupts: Check for pending play card placement
  const pendingPlayResult = handleCheckPendingPlay(G, playerId);
  if (pendingPlayResult) return pendingPlayResult;

  const playTriggerOrder = openQueuedPlayTriggerOrder(G);
  if (playTriggerOrder) return playTriggerOrder;

  // 2. Terminal case: nothing to do
  if (!ensureActiveResolution(G)) {
    logger.debug('>>> resolvePendingAbilityQueue: No more pending, cleaning up');
    return cleanupComplete(G, playerId);
  }

  const pending = G.pendingAbilities[0];
  if (!pending) {
    G.activeResolution = undefined;
    return 'CONTINUE';
  }

  const phase = G.activeResolution?.phase;
  const activePlayerId = pending.playerId || playerId;

  if (phase) {
    return handleActivePhase(G, pending, activePlayerId, initialCount, phase);
  }

  // activeResolution exists but has no phase — it's stale (e.g. manually set by a test
  // or left over from a previous flow). Clear it so ensureActiveResolution can
  // reinitialize properly on the next iteration.
  logger.debug('>>> resolveSingleStep: activeResolution has no phase, clearing stale state');
  G.activeResolution = undefined;
  return 'CONTINUE';
}

function logResolutionSnapshot(G: GameState, phase: ResolutionPhase | undefined) {
  logger.debug(
    `>>> resolvePendingAbilityQueue (phase: ${phase}, pending: ${G.pendingAbilities.length}, corrId: ${G.activeResolution?.correlationId})`,
  );
  // SNAPSHOT: Log current resolution state for AI debugging
  logger.debug(
    `[SNAPSHOT] Active: ${G.activeResolution?.ability?.id} on ${G.activeResolution?.sourceCardId}. Queue: ${G.pendingAbilities.map((p) => p.ability?.id ?? 'unknown').join(' -> ')}`,
  );
}

function processHandlerResult(result: ResolutionResult | void): ResolutionResult | 'CONTINUE' {
  if (result && typeof result === 'object') {
    logger.debug(`>>> resolvePendingAbilityQueue: Returning ${result.status}`);
    return result;
  }
  return 'CONTINUE';
}

function handleMissingHandler(G: GameState, phase: ResolutionPhase | undefined): 'CONTINUE' {
  logger.warn(`No handler for phase: ${phase}`);
  G.pendingAbilities.shift();
  G.activeResolution = undefined;
  return 'CONTINUE';
}

/**
 * High-level orchestration for resolving the pending ability queue.
 * Migrated to a modular Action Map pattern for better maintainability.
 */
export function resolvePendingAbilityQueue(
  G: GameState,
  playerId: string,
  initialCount: number = 0,
): ResolutionResult {
  // Recursion protection
  if (G.isResolving) {
    logger.debug(
      '>>> resolvePendingAbilityQueue: Already in a resolution loop, ignoring recursive call',
    );
    return { status: 'COMPLETE', playerId };
  }

  G.isResolving = true;

  try {
    const MAX_ITERATIONS = 200;
    let iterations = 0;
    while (true) {
      if (++iterations > MAX_ITERATIONS) {
        logger.error(
          `resolvePendingAbilityQueue: exceeded ${MAX_ITERATIONS} iterations — breaking`,
        );
        return { status: 'COMPLETE', playerId };
      }
      const stepResult = resolveSingleStep(G, playerId, initialCount);
      if (stepResult !== 'CONTINUE') return stepResult;
    }
    // while (true) {
    //   const stepResult = resolveSingleStep(G, playerId, initialCount);
    //   if (stepResult !== 'CONTINUE') {
    //     return stepResult;
    //   }
    // }
  } finally {
    G.isResolving = false;
  }
}
