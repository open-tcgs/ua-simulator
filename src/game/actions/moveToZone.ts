import { getSimultaneousMoveIds, resolveLineMovementBatch } from '../movement/lineMovementBatch';
import {
  bindInterruptedPlacement,
  capturePlacementAction,
} from '../effectResolver/logic/placementActionContinuation';
import {
  GameState,
  ActionZones,
  MoveToZoneAction,
  ZoneChangeCause,
  EffectAction,
} from '@core-types';
import type { PendingFieldPlacementContinuation } from '../../types/gameState/resolution/pendingPlayCard';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { moveCard } from '../effectResolver/mutators/moveCard';
import { executeAttachment } from '../movement/movement';
import { canResumeFieldPlacementBatch, storeFieldPlacementBatch } from '../movement/continuations';
import { canAttachCardUnder, clearRaidBaseLink } from '../movement/stackTopology';
import {
  resolveTargetIds,
  isAreaTarget,
  getPower,
  getTurnPlayerId,
} from '../effectResolver/queries';
import { findCardById } from '../effectResolver/queries/findCardById';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { resolveOtherLineDestination } from '../effectResolver/queries/resolveOtherLineDestination';
import { isProtectedFromAction } from '../effectResolver/queries/isProtectedFromAction';
import { isOwnerChosenMove } from '../effectResolver/queries/isOwnerChosenMove';
import { isOrderedZonePlacementUnchanged } from '../visibility';
import { nanoid } from 'nanoid';
import { buildAbilityMoveCause } from './zoneChangeCause';
import { captureRaidBaseResult } from './saveRaidBase';
import {
  appendSavedActionResult,
  initializeSavedActionResult,
  recordSuccessfulSavedMove,
} from './saveActionResult';
import { executeActions } from '../effectResolver/execute';
import {
  getUnderMoveHost,
  resolveUnderMoveTargets,
} from '../effectResolver/queries/resolveUnderMoveTargets';

const isActionZone = (val: unknown): val is ActionZones => {
  const validZones = [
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
  return typeof val === 'string' && validZones.includes(val);
};

const resolveTargetZone = (action: MoveToZoneAction): ActionZones | undefined => {
  const zone = action.destinationZone;
  return isActionZone(zone) ? zone : undefined;
};

const resolveTargetIdsForMove = (
  G: GameState,
  action: MoveToZoneAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): string[] => {
  return action.sourceZone === 'under'
    ? resolveUnderMoveTargets(G, action, sourceCardId, playerId, ctx?.triggerContext)
    : resolveTargetIds(G, action, sourceCardId, playerId, ctx?.triggerContext);
};

const getMoveSourceId = (
  G: GameState,
  targetZone: ActionZones,
  action: MoveToZoneAction,
  sourceCardId: string,
): string | undefined => {
  const destinationCardId = getUnderDestinationCardId(targetZone, action);
  if (!destinationCardId) return sourceCardId;
  return destinationCardId === 'lastChosen' ? getLastChosenTargetId(G) : destinationCardId;
};

function getUnderDestinationCardId(
  targetZone: ActionZones,
  action: MoveToZoneAction,
): string | undefined {
  if (targetZone !== 'under') return undefined;
  const { destinationCardId } = action;
  return destinationCardId && destinationCardId !== 'self' ? destinationCardId : undefined;
}

function getLastChosenTargetId(G: GameState): string | undefined {
  return G.activeResolution?.targets?.[0] ?? G.activeResolution?.targetHistory?.at(-1)?.[0];
}

const getMoveLocation = (action: MoveToZoneAction): 'top' | 'bottom' | undefined => {
  if (action.moveLocation === 'top' || action.moveLocation === 'bottom') {
    return action.moveLocation;
  }
  if (action.remainingCardsPosition === 'top' || action.remainingCardsPosition === 'bottom') {
    return action.remainingCardsPosition;
  }
  return undefined;
};

function storeMoveContinuation(
  G: GameState,
  targetIds: string[],
  nextIndex: number,
  movedCount: number,
  playerId: string,
  action: MoveToZoneAction | undefined,
  resultCount?: number,
): void {
  if (!G.activeResolution?.pendingMoveReplacement) return;
  G.activeResolution.pendingMoveReplacement.continuation = {
    actionType: 'moveToZone',
    remainingTargetIds: targetIds.slice(nextIndex),
    runningCount: movedCount,
    playerId,
    action,
    resultCount,
  };
}

function isMoveTargetProtected(
  G: GameState,
  cardId: string,
  playerId: string,
  targetZone: ActionZones,
  isAreaEffect?: boolean,
  action?: MoveToZoneAction,
): boolean {
  const card = findCardById(G, cardId);
  const sourceZone = findCardContainer(G, cardId)?.zone;
  const effectiveDestination = sourceZone
    ? resolveOtherLineDestination(targetZone, sourceZone)
    : targetZone;
  return (
    !!card &&
    isProtectedFromAction(
      G,
      card,
      'moveToZone',
      playerId,
      effectiveDestination,
      isAreaEffect || isOwnerChosenMove(G, action, playerId, cardId),
    )
  );
}

function findResolvingCardId(G: GameState, cardId: string): string | undefined {
  return G.resolution.find((card) => card.gameCardId === cardId)?.gameCardId;
}

type ZoneMovement = {
  targetZone: ActionZones;
  sourceCardId: string;
  attachmentHostId?: string;
  playerId: string;
  context?: ResolverContext;
  moveLocation?: 'top' | 'bottom';
  faceUpTopCard?: boolean;
  movementBatchId: string;
  action?: MoveToZoneAction;
  movementCause?: ZoneChangeCause;
  isAreaEffect?: boolean;
  resultCount?: number;
};

export function moveTargetCards(
  G: GameState,
  targetIds: string[],
  movement: ZoneMovement,
  initialMovedCount = 0,
): number | ResolutionResult {
  let movedCount = initialMovedCount;
  for (let i = 0; i < targetIds.length; i++) {
    const outcome = moveTargetCard(G, targetIds[i], movement);
    if (typeof outcome === 'object') {
      storeInterruptedMovement(G, targetIds, i + 1, movedCount, movement, outcome);
      return outcome.result;
    }
    movedCount += outcome;
  }
  return movement.resultCount ?? movedCount;
}

type MovementOrigin = NonNullable<ReturnType<typeof findCardContainer>>;

function isZoneMoveBlocked(
  G: GameState,
  id: string,
  source: MovementOrigin,
  destination: ActionZones,
  movement: ZoneMovement,
): boolean {
  const { attachmentHostId, sourceCardId, playerId, action, isAreaEffect } = movement;
  return (
    isNoOpZoneMove(source, id, destination, movement) ||
    (destination === 'under' &&
      !canAttachCardUnder(G, id, attachmentHostId ?? sourceCardId, source.parentCardId)) ||
    isMoveTargetProtected(G, id, playerId, destination, isAreaEffect, action)
  );
}

function isNoOpZoneMove(
  source: MovementOrigin,
  id: string,
  destination: ActionZones,
  movement: ZoneMovement,
): boolean {
  if (source.zone !== destination || destination === 'under') return false;
  if (destination !== 'deck' && destination !== 'life') return true;
  return isOrderedZonePlacementUnchanged(
    source.container,
    id,
    destination,
    movement.moveLocation,
    movement.faceUpTopCard,
  );
}

function moveTargetCard(
  G: GameState,
  id: string,
  movement: ZoneMovement,
): 0 | 1 | InterruptedZoneMove {
  const source = findCardContainer(G, id);
  if (!source) return 0;
  const { targetZone, sourceCardId, context, action } = movement;
  const destination = resolveOtherLineDestination(targetZone, source.zone);
  if (isZoneMoveBlocked(G, id, source, destination, movement)) return 0;

  const eventStart = G.turnHistory.events.length;
  const bpBeforeMove = getPreMovePower(G, id, context);
  const cause =
    movement.movementCause ??
    buildAbilityMoveCause(
      destination,
      sourceCardId,
      movement.movementBatchId,
      { ...context, resolvingPlayerId: context?.resolvingPlayerId ?? movement.playerId },
      findResolvingCardId(G, id),
    );
  const saveBase = captureRaidBaseResult(G, action, id);
  const result = applyZoneMove(G, id, destination, movement, cause);
  if (result) {
    return { result, cause, requestedDestination: destination };
  }
  if (
    !recordSuccessfulSavedMove(G, action?.saveResultAs, id, destination, eventStart, bpBeforeMove)
  )
    return 0;
  saveBase?.();
  clearDepartedRaidLink(G, id, source, movement);
  return 1;
}

function applyZoneMove(
  G: GameState,
  cardId: string,
  destination: ActionZones,
  movement: ZoneMovement,
  cause: ZoneChangeCause,
): ResolutionResult | void {
  const { attachmentHostId, sourceCardId, context, moveLocation, faceUpTopCard } = movement;
  const hostOrSourceId = attachmentHostId ?? sourceCardId;
  if (destination === 'under') {
    const result = executeAttachment(G, {
      cardId,
      hostId: hostOrSourceId,
      context,
      cause,
      position: moveLocation,
      faceUpTop: faceUpTopCard,
    });
    return result.kind === 'pending' ? result.resolution : undefined;
  }
  return moveCard(
    G,
    cardId,
    destination,
    hostOrSourceId,
    context,
    cause,
    moveLocation,
    faceUpTopCard,
  );
}

function clearDepartedRaidLink(
  G: GameState,
  id: string,
  source: MovementOrigin,
  { action, sourceCardId }: ZoneMovement,
): void {
  if (action?.sourceZone !== 'under' || source.zone === 'under') return;
  const host = getUnderMoveHost(G, action, sourceCardId);
  if (host?.raidedCard === id) {
    clearRaidBaseLink(host);
  }
}

type InterruptedZoneMove = {
  result: ResolutionResult;
  cause: ZoneChangeCause;
  requestedDestination: ActionZones;
};

function storeInterruptedMovement(
  G: GameState,
  targetIds: string[],
  nextIndex: number,
  movedCount: number,
  movement: ZoneMovement,
  { cause, requestedDestination }: InterruptedZoneMove,
): void {
  const {
    targetZone,
    sourceCardId,
    attachmentHostId,
    playerId,
    context,
    moveLocation,
    faceUpTopCard,
    movementBatchId,
    action,
    resultCount,
  } = movement;
  storeMoveContinuation(G, targetIds, nextIndex, movedCount, playerId, action, resultCount);
  storeFieldPlacementBatch(G, {
    resolverPlayerId: playerId,
    remainingTargetIds: targetIds.slice(nextIndex),
    runningCount: movedCount,
    resultCount,
    targetZone,
    requestedDestination,
    moveSourceCardId: attachmentHostId ?? sourceCardId,
    moveLocation,
    faceUpTopCard: faceUpTopCard ?? false,
    movementBatchId,
    movementCause: cause,
    sourceAbilityId: context?.sourceAbilityId ?? context?.triggerContext?.specificAbilityId,
    triggerZoneChangeCause: context?.triggerContext?.zoneChangeCause,
  });
}

/**
 * Record a card that the field owner placed into removal so a paused
 * moveToZone could complete onto a full line.
 */
export function recordFieldPlacementDisplacement(
  G: GameState,
  continuation: PendingFieldPlacementContinuation | undefined,
  displacedCardId: string,
): void {
  if (!continuation || !canResumeFieldPlacementBatch(G, continuation)) return;
  const action = G.activeResolution?.ability?.actions[continuation.actionIndex];
  if (action?.type !== 'moveToZone') return;
  appendSavedActionResult(G, action.saveDisplacedResultAs, displacedCardId);
}

export function createPlacementResolverContext(
  G: GameState,
  continuation: PendingFieldPlacementContinuation,
): ResolverContext {
  // The caller has validated the continuation against this active resolution.
  const activeResolution = G.activeResolution!;
  const triggerContext = activeResolution.context ?? {
    playerId: continuation.resolverPlayerId,
    specificAbilityId: continuation.sourceAbilityId,
    zoneChangeCause: continuation.triggerZoneChangeCause,
  };
  return {
    executeActions: (state, actions, sourceCardId, playerId, initialCount) =>
      executeActions(state, actions, sourceCardId, playerId, initialCount, triggerContext),
    resolvingPlayerId: continuation.resolverPlayerId,
    sourceAbilityId: continuation.movementCause?.sourceAbilityId ?? continuation.sourceAbilityId,
    sourceTiming: continuation.movementCause?.timing ?? activeResolution.ability?.timing,
    triggerContext,
  };
}

function isMovementAreaEffect(action?: EffectAction): boolean {
  return (
    action?.type === 'reveal' || (action?.type === 'moveToZone' && isAreaTarget(action.target))
  );
}

/** Resume the exact moveToZone action that was paused by a field replacement. */
export function resumeFieldPlacementMoveToZone(
  G: GameState,
  continuation: PendingFieldPlacementContinuation,
  placedCount: 0 | 1 = 1,
): number | ResolutionResult {
  if (!canResumeFieldPlacementBatch(G, continuation)) {
    return { status: 'INVALID', playerId: continuation.resolverPlayerId };
  }

  const ctx = createPlacementResolverContext(G, continuation);
  const action = G.activeResolution?.ability?.actions[continuation.actionIndex];
  return moveTargetCards(
    G,
    continuation.remainingTargetIds,
    {
      targetZone: continuation.targetZone,
      sourceCardId: continuation.sourceCardId,
      attachmentHostId: continuation.moveSourceCardId,
      playerId: continuation.resolverPlayerId,
      context: ctx,
      moveLocation: continuation.moveLocation,
      faceUpTopCard: continuation.faceUpTopCard,
      movementBatchId: continuation.movementBatchId,
      action: action?.type === 'moveToZone' ? action : undefined,
      movementCause: continuation.movementCause,
      isAreaEffect: isMovementAreaEffect(action),
      resultCount: continuation.resultCount,
    },
    continuation.runningCount + placedCount,
  );
}

function resolveSimultaneousLineMovement(
  G: GameState,
  targetIds: string[],
  playerId: string,
  sourceCardId: string,
  movementBatchId: string,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const cause = buildAbilityMoveCause('otherLine', sourceCardId, movementBatchId, ctx);
  const owner = capturePlacementAction(G, 'moveToZone');
  const result = resolveLineMovementBatch(
    G,
    { cardIds: targetIds, playerId, removals: [] },
    cause,
    ctx,
  );
  if (G.pendingPlayCard?.lineMovementBatch) {
    bindInterruptedPlacement(G, owner, G.pendingPlayCard.cardId, result);
  }
  return result;
}

export const moveToZoneHandler = (
  G: GameState,
  action: MoveToZoneAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const targetZone = resolveTargetZone(action);
  if (!targetZone) {
    console.warn('moveToZoneHandler: No target zone specified', action);
    return 0;
  }

  initializeSavedActionResult(G, action.saveResultAs);
  initializeSavedActionResult(G, action.saveDisplacedResultAs);
  initializeSavedActionResult(G, action.saveRaidBaseAs);
  const targetIds = resolveTargetIdsForMove(G, action, sourceCardId, playerId, ctx);
  const moveSourceCardId = getMoveSourceId(G, targetZone, action, sourceCardId);
  if (!moveSourceCardId) return 0;
  const moveLocation = getMoveLocation(action);
  const faceUpTopCard = !!action.faceUpOnTop;
  const movementBatchId = nanoid(8);
  if (action.simultaneous && targetIds.length > 0) {
    const cardIds = getSimultaneousMoveIds(G, action, targetIds, playerId, sourceCardId);
    if (!cardIds) return { status: 'INVALID', playerId };
    return resolveSimultaneousLineMovement(
      G,
      cardIds,
      playerId,
      sourceCardId,
      movementBatchId,
      ctx,
    );
  }

  // Deck bottom is stored at index 0. Moving one card at a time therefore
  // prepends each card, so process a submitted bottom order in reverse.
  const orderedTargetIds =
    targetZone === 'deck' && moveLocation === 'bottom' ? [...targetIds].reverse() : targetIds;

  const isArea = isAreaTarget(action.target);
  return moveTargetCards(G, orderedTargetIds, {
    targetZone,
    sourceCardId,
    attachmentHostId: moveSourceCardId,
    playerId,
    context: ctx,
    moveLocation,
    faceUpTopCard,
    movementBatchId,
    action,
    isAreaEffect: isArea,
  });
};

function getPreMovePower(G: GameState, id: string, ctx?: ResolverContext): number | undefined {
  const card = findCardById(G, id);
  const owner = findCardContainer(G, id)?.playerId;
  return card && owner
    ? getPower(card, G, owner, getTurnPlayerId(G, ctx?.triggerContext))
    : undefined;
}
