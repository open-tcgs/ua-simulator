import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { GameState } from '@core-types';
import { logger } from '@engine/utils';
import { getPlayerField } from './getPlayerField';
import { getOpponentField } from './getOpponentField';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getEffectiveCount } from './getEffectiveCount';
import { getProtectionOperationContext } from './getProtectionOperationContext';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { getRaidStackPlayTargets } from './getRaidStackPlayTargets';
import { isTargetProtected } from './isTargetProtected';
import { isOwnerChosenMove } from './isOwnerChosenMove';
import {
  getValidTargetsForAction,
  getValidTriggeringCardTargets,
  isTriggeringCardAction,
} from './getValidTargetsForAction';
import { matchesRestrictions } from './matchesRestrictions';
import { getAttacker } from './getAttacker';
import { isInteractiveAction } from '../logic/interactiveActions';
import { ActionWithField, hasActionField, TargetAction } from './actionLike';
import { TriggerContext } from '../types';
import {
  getCompletedResultCardIds,
  getSavedActionResultRemainder,
  isExcludedSavedResultCard,
} from '../../actions/saveActionResult';

function resolveSpecialTargetIds(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] | undefined {
  if (action.target === 'causalSource') {
    return resolveCausalSourceTarget(G, action, sourceCardId, playerId, context);
  }
  if (isTriggeringCardAction(action)) {
    return getValidTriggeringCardTargets(G, action, playerId, sourceCardId, context);
  }
  if (action.target === 'directReturnedRaidBase') {
    return resolveDirectReturnedRaidBaseTarget(G, action, sourceCardId, playerId, context);
  }
  return action.type === 'playCard'
    ? getRaidStackPlayTargets(G, action, sourceCardId, playerId, context)
    : undefined;
}

function clampNonInteractiveTargets(
  targetIds: string[],
  effectiveCount: number | 'all' | undefined,
  isInteractive: boolean,
): string[] {
  if (!isInteractive && typeof effectiveCount === 'number' && targetIds.length > effectiveCount) {
    return targetIds.slice(0, effectiveCount);
  }
  return targetIds;
}

export function resolveTargetIds(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  const specialTargets = resolveSpecialTargetIds(G, action, sourceCardId, playerId, context);
  if (specialTargets) {
    const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);
    return specialTargets.filter(
      (cardId) => !isExcludedSavedResultCard(G, restrictions.excludeSavedResultKey, cardId),
    );
  }

  const effectiveCount = getTargetResolutionCount(G, action, sourceCardId, playerId);
  const isInteractive = isInteractiveAction(action) && effectiveCount !== 'all';
  const rawTargetIds = resolveBaseTargetIds(
    G,
    action,
    sourceCardId,
    playerId,
    isInteractive,
    context,
  );
  const targetIds = clampNonInteractiveTargets(rawTargetIds, effectiveCount, isInteractive);

  // Final validation: Filter out untargetable cards for choice-based targeting
  if (isIdentityTarget(action.target) && targetIds.length > 0) {
    return filterProtectedTargets(
      G,
      targetIds,
      sourceCardId,
      playerId,
      getEffectiveRestrictions(G, action, sourceCardId, playerId, context).excludeSavedResultKey,
      action,
      hasActionField(action, 'destinationZone') ? action.destinationZone : undefined,
      context,
      getProtectionOperationContext(G, action, sourceCardId, playerId, context),
    );
  }

  return targetIds;
}

/**
 * Resolve the exact card that caused this trigger. This intentionally bypasses
 * the ordinary target scans: restrictions can make the causal card ineligible,
 * but must never find a different replacement card.
 */
function resolveCausalSourceTarget(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  const triggerContext = context ?? G.activeResolution?.context;
  const causeCardId = triggerContext?.causeCardId;
  if (!causeCardId) return [];

  const causeCard = findCardById(G, causeCardId);
  if (!causeCard) return [];

  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, triggerContext);
  const container = findCardContainer(G, causeCardId);
  if (!container) return [];
  if (restrictions.zones && !restrictions.zones.includes(container.zone as never)) return [];
  if (
    !matchesRestrictions(causeCard, restrictions, {
      G,
      playerId,
      sourceCardId,
      skipProtectionCheck: true,
    })
  ) {
    return [];
  }

  return [causeCardId];
}

/**
 * The direct base is fixed by the post-return event. Restrictions validate
 * that identity but are never allowed to substitute another sideline card.
 */
function resolveDirectReturnedRaidBaseTarget(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  const directBaseContext = getDirectReturnedRaidBaseContext(
    context ?? G.activeResolution?.context,
  );
  if (!directBaseContext) return [];
  const { directBaseId } = directBaseContext;
  if (!directBaseId) return [];
  const directBase = findCardById(G, directBaseId);
  const container = findCardContainer(G, directBaseId);
  if (!directBase || !isCapturedDirectBaseInSideline(container, playerId)) return [];

  const restrictions = getEffectiveRestrictions(
    G,
    action,
    sourceCardId,
    playerId,
    directBaseContext,
  );
  if (restrictions.zones && !restrictions.zones.includes(container.zone as never)) return [];
  if (
    !matchesRestrictions(directBase, restrictions, {
      G,
      playerId,
      sourceCardId,
      skipProtectionCheck: true,
    })
  )
    return [];

  return [directBaseId];
}

function getDirectReturnedRaidBaseContext(context?: TriggerContext): TriggerContext | undefined {
  if (!context?.wasRaidTopReturnReplacement || !context.directBaseId) return undefined;
  return context.directBaseResultingZone === 'sidelined' ? context : undefined;
}

function isCapturedDirectBaseInSideline(
  container: ReturnType<typeof findCardContainer>,
  playerId: string,
): container is NonNullable<ReturnType<typeof findCardContainer>> {
  return container?.zone === 'sidelined' && container.playerId === playerId;
}

function getTargetResolutionCount(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
): number | 'all' | undefined {
  if (action.type !== 'modifyBP' || !action.dynamicCount) {
    return getEffectiveCount(G, action, sourceCardId, playerId);
  }

  return getEffectiveCount(G, { ...action, dynamicCount: undefined }, sourceCardId, playerId);
}

function resolveBaseTargetIds(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  isInteractive: boolean,
  context?: TriggerContext,
): string[] {
  if (action.chosenTargets && action.chosenTargets.length > 0) {
    return action.chosenTargets;
  }
  if (!isInteractive && (action.target === 'choice' || action.target === 'opponentChoice')) {
    return getValidTargetsForAction(G, action, playerId, sourceCardId, context);
  }
  const savedResultTargetIds = resolveSavedResultTargetIds(
    G,
    action,
    sourceCardId,
    playerId,
    context,
  );
  if (savedResultTargetIds) {
    return savedResultTargetIds;
  }
  if (action.target === 'battleOpponent') {
    return resolveBattleOpponentTarget(G, sourceCardId);
  }
  if (isIdentityTarget(action.target)) {
    return resolveIdentityTargets(action, sourceCardId);
  }
  if (isOpponentSideTarget(action.target)) {
    return resolveOpponentSideTargets(G, action, playerId, context);
  }
  return resolveDefaultSideTargets(G, action, playerId, context);
}

function resolveSavedResultTargetIds(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] | undefined {
  if (action.target === 'savedResult') {
    return resolveSavedResultTarget(G, action, sourceCardId, playerId, context);
  }
  if (action.target === 'savedResultRemainder') {
    return resolveSavedResultRemainderTarget(G, action);
  }
  return undefined;
}

function filterProtectedTargets(
  G: GameState,
  targetIds: string[],
  sourceCardId: string,
  playerId: string,
  excludeSavedResultKey: ReturnType<typeof getEffectiveRestrictions>['excludeSavedResultKey'],
  action: TargetAction,
  destinationZone?: ActionWithField<'destinationZone'>['destinationZone'],
  context?: TriggerContext,
  operationContext?: Parameters<typeof isTargetProtected>[10],
): string[] {
  return targetIds.filter((id) => {
    const card = findCardById(G, id);
    if (!card) return true;
    if (isExcludedSavedResultCard(G, excludeSavedResultKey, id)) return false;
    const protected_ = isTargetProtected(
      G,
      card,
      sourceCardId,
      playerId,
      action.type,
      destinationZone,
      'ability',
      context?.turnPlayerId,
      isOwnerChosenMove(G, action, playerId, id),
      undefined,
      operationContext,
    );
    if (protected_) {
      logger.debug(`[TARGETS] Filtering out protected target ${resolveCardDefinition(card).name} (${id})`);
    }
    return !protected_;
  });
}

function isIdentityTarget(target?: string): boolean {
  return (
    target === 'self' ||
    target === 'choice' ||
    target === 'opponentChoice' ||
    target === 'opponentDecision'
  );
}

function isOpponentSideTarget(target?: string): boolean {
  return (
    target === 'opponentFrontLine' || target === 'opponentEnergyLine' || target === 'opponentAll'
  );
}

export function isAreaTarget(target?: string): boolean {
  return (
    target === 'opponentFrontLine' ||
    target === 'opponentEnergyLine' ||
    target === 'opponentAll' ||
    target === 'frontLine' ||
    target === 'energyLine' ||
    target === 'all'
  );
}

function resolveDefaultSideTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  context?: TriggerContext,
): string[] {
  switch (action.target) {
    case 'frontLine':
      return resolveFrontLineTarget(G, playerId);
    case 'energyLine':
      return resolveEnergyLineTarget(G, playerId);
    case 'all':
      return getValidTargetsForAction(G, action, playerId, undefined, context);
    case 'lastMovedCard':
      return resolveLastMovedCardTarget(G);
    case 'lastChosen':
      return resolveLastChosenTarget(G);
    case 'targetGroup':
      return resolveTargetGroupTarget(G, action);
    default:
      return [];
  }
}

function resolveTargetGroupTarget(G: GameState, action: TargetAction): string[] {
  const groupKey = hasActionField(action, 'targetGroup') ? action.targetGroup : undefined;
  if (!groupKey || !G.activeResolution?.targetGroups) return [];
  return G.activeResolution.targetGroups[groupKey] ?? [];
}

function resolveLastMovedCardTarget(G: GameState): string[] {
  if (G.activeResolution?.lastMovedCardId) {
    return [G.activeResolution.lastMovedCardId];
  }
  return [];
}

function resolveSavedResultTarget(
  G: GameState,
  action: TargetAction,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): string[] {
  const key = hasActionField(action, 'resultKey') ? action.resultKey : undefined;
  const ids = getCompletedResultCardIds(
    G,
    key,
    hasActionField(action, 'playEvent') ? action.playEvent : undefined,
  );
  if (ids.length === 0) return ids;
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);
  return ids.filter((id) => {
    const card = findCardById(G, id);
    const location = findCardContainer(G, id);
    if (!card || !location) return false;
    if (restrictions.zones && !restrictions.zones.some((zone) => zone === location.zone))
      return false;
    return matchesRestrictions(card, restrictions, {
      G,
      sourceCardId,
      playerId,
      skipProtectionCheck: true,
    });
  });
}

function resolveSavedResultRemainderTarget(G: GameState, action: TargetAction): string[] {
  return getSavedActionResultRemainder(
    G,
    hasActionField(action, 'resultKey') ? action.resultKey : undefined,
  );
}

function resolveBattleOpponentTarget(G: GameState, sourceCardId: string): string[] {
  const attackerId = resolveCurrentAttackerCardId(G);
  const blockerId = G.combatState.blockerCardId ?? resolveCurrentBlockerId(G);

  if (attackerId === sourceCardId && blockerId) return [blockerId];
  if (blockerId === sourceCardId && attackerId) return [attackerId];
  return [];
}

function resolveCurrentAttackerCardId(G: GameState): string | null {
  return getAttacker(G)?.gameCardId ?? null;
}

function resolveCurrentBlockerId(G: GameState): string | null {
  const { blockerIndex, snipeTargetIndex, targetedPlayer } = G.combatState;
  const index = snipeTargetIndex ?? blockerIndex;
  if (index === null || index === undefined) return null;

  const field = getPlayerField(G, targetedPlayer);
  return field.frontLine[index]?.gameCardId ?? null;
}

function resolveIdentityTargets(action: TargetAction, sourceCardId: string): string[] {
  if (action.target === 'self') return [sourceCardId];
  if (action.chosenTargets && action.chosenTargets.length > 0) return action.chosenTargets;
  return [];
}

function resolveOpponentSideTargets(
  G: GameState,
  action: TargetAction,
  playerId: string,
  context?: TriggerContext,
): string[] {
  switch (action.target) {
    case 'opponentFrontLine':
      return resolveFrontLineTarget(G, playerId, true);
    case 'opponentEnergyLine':
      return resolveEnergyLineTarget(G, playerId, true);
    case 'opponentAll':
      return getValidTargetsForAction(G, action, playerId, undefined, context);
    default:
      return [];
  }
}

function resolveFrontLineTarget(G: GameState, playerId: string, isOpponent = false): string[] {
  const field = isOpponent ? getOpponentField(G, playerId) : getPlayerField(G, playerId);
  return field.frontLine.filter(Boolean).map((c) => c!.gameCardId);
}

function resolveEnergyLineTarget(G: GameState, playerId: string, isOpponent = false): string[] {
  const field = isOpponent ? getOpponentField(G, playerId) : getPlayerField(G, playerId);
  return field.energyLine.filter(Boolean).map((c) => c!.gameCardId);
}

function resolveLastChosenTarget(G: GameState): string[] {
  if (G.activeResolution?.targets && G.activeResolution.targets.length > 0) {
    return G.activeResolution.targets;
  }
  return G.activeResolution?.targetHistory?.at(-1) ?? [];
}
