import { getAllAbilities } from '../selectors/cardRuntime';
import { isWithinFieldSelectionStatSum } from '../effectResolver/queries/fieldSelectionStatSum';
import { GameState, SidelineAction } from '@core-types';
import { moveCard } from '../effectResolver/mutators/moveCard';
import type { MovementResult } from '../movement/contracts';
import { executeMovement } from '../movement/movement';
import { conditionsMet, findCardContainer, resolveTargetIds } from '../effectResolver/queries';
import { findCardById } from '../effectResolver/queries/findCardById';
import { isSidelineExecutionProtected } from '../effectResolver/queries/isProtectedFromAction';
import { ResolverContext } from '../effectResolver/types';
import { ResolutionResult } from '../effectResolver/types';
import { captureRaidBaseResult } from './saveRaidBase';
import {
  initializeSavedActionResult,
  appendSavedSidelineResult,
  initializeCompletedActionResult,
} from './saveActionResult';
import { nanoid } from 'nanoid';
import { buildAbilityMoveCause } from './zoneChangeCause';
import { isAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';

function hasSpecialTriggerHandRedirect(G: GameState, cardId: string, playerId: string): boolean {
  const card = findCardById(G, cardId);
  if (!card) return false;

  const abilities = getAllAbilities(card, G);
  return abilities.some(
    (ability) =>
      ability.timing === 'continuous' &&
      !isAbilitySuppressed(card, ability, G, 'card') &&
      conditionsMet(G, ability, cardId, playerId) &&
      ability.actions.some(
        (action) =>
          action.type === 'replacementEffect' &&
          action.effectType === 'specialTriggerHandRedirect' &&
          conditionsMet(G, action, cardId, playerId),
      ),
  );
}

function shouldRedirectSpecialTriggerSideline(
  G: GameState,
  targetCardId: string,
  playerId: string,
): boolean {
  const ability = G.activeResolution?.ability;
  const sourceCardId = G.activeResolution?.sourceCardId;
  const targetContainer = findCardContainer(G, targetCardId);

  return !!(
    ability?.timing === 'onTrigger' &&
    ability.triggerType === 'special' &&
    sourceCardId &&
    targetContainer &&
    targetContainer.playerId !== playerId &&
    hasSpecialTriggerHandRedirect(G, targetCardId, targetContainer.playerId)
  );
}

function redirectSpecialTriggerToHand(
  G: GameState,
  sourceCardId: string,
  ctx?: ResolverContext,
): boolean {
  const sourceContainer = findCardContainer(G, sourceCardId);
  if (!sourceContainer || sourceContainer.zone !== 'resolution') return false;

  const result = moveCard(G, sourceCardId, 'hand', sourceCardId, ctx, 'ability');
  return !(typeof result === 'object' && 'status' in result);
}

function applySpecialTriggerRedirect(
  G: GameState,
  targetCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): boolean {
  const sourceCardId = G.activeResolution?.sourceCardId;
  return !!(
    sourceCardId &&
    shouldRedirectSpecialTriggerSideline(G, targetCardId, playerId) &&
    redirectSpecialTriggerToHand(G, sourceCardId, ctx)
  );
}

function moveTargetToSideline(
  G: GameState,
  targetCardId: string,
  sourceCardId: string,
  movementBatchId: string,
  ctx?: ResolverContext,
): MovementResult {
  return executeMovement(G, {
    cardId: targetCardId,
    destination: { zone: 'sidelined' },
    sourceCardId,
    cause: buildAbilityMoveCause('sidelined', sourceCardId, movementBatchId, ctx),
    context: ctx,
  });
}

function isSidelineTargetProtected(
  G: GameState,
  targetId: string,
  sourceCardId: string,
  playerId: string,
  action: SidelineAction,
): boolean {
  return isSidelineExecutionProtected(G, targetId, sourceCardId, playerId, action);
}

/**
 * Handle 'sideline' action.
 */
export const sidelineHandler = (
  G: GameState,
  action: SidelineAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  const withinLimit = isWithinFieldSelectionStatSum(G, action, targetIds, {
    sourceCardId,
    playerId,
    context: ctx?.triggerContext,
  });
  initializeCompletedActionResult(G, action.saveResultAs, 'sideline');
  initializeSavedActionResult(G, action.saveRaidBaseAs);
  if (!withinLimit) return 0;
  const movementBatchId = nanoid(8);
  let movedCount = 0;

  for (let i = 0; i < targetIds.length; i++) {
    const id = targetIds[i];
    if (isSidelineTargetProtected(G, id, sourceCardId, playerId, action)) continue;
    if (applySpecialTriggerRedirect(G, id, playerId, ctx)) {
      continue;
    }
    const eventStart = G.turnHistory.events.length;
    const saveBase = captureRaidBaseResult(G, action, id);
    const result = moveTargetToSideline(G, id, sourceCardId, movementBatchId, ctx);
    if (result.kind === 'pending') {
      if (G.activeResolution?.pendingMoveReplacement) {
        G.activeResolution.pendingMoveReplacement.continuation = {
          actionType: 'sideline',
          remainingTargetIds: targetIds.slice(i + 1),
          runningCount: movedCount,
          playerId,
          sourceCardId,
          action,
        };
      }
      return result.resolution;
    }
    saveBase?.();
    appendSavedSidelineResult(G, action.saveResultAs, id, eventStart);
    movedCount++;
  }

  return movedCount;
};
