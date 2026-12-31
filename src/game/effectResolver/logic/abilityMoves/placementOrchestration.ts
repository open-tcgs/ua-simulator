import { optionalCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { Immer } from 'immer';
import { finishEnergyReplacement, resumeFailedEnergyReplacement } from './moveReplacement';
import { offerLineOverflowReplacement } from '../../../movement/replacements';
import { validateLineOverflowChoice } from '../../../movement/replacementDecision';
import { executeActions } from '../../execute';
import {
  getLineBatchReplacementTargets,
  resolveLineMovementBatch,
} from '../../../movement/lineMovementBatch';
import { displaceFieldCard, executeMovement } from '../../../movement/movement';
import { setTurnPhase } from '../../../turnPhase';
import { moveCard as moveCardInGameState } from '../../mutators/moveCard';
import { hasCommittedOptionalCost } from '../../queries/hasCommittedOptionalCost';
import {
  type EffectAction,
  GameState,
  INVALID_MOVE,
  MovedToZoneEvent,
  type PendingMoveReplacement,
  ResolutionDecisionToken,
} from '@core-types';
import { ResolutionResult } from '../../types';
import {
  canEnterFieldZone,
  checkPlayRestrictions,
  findCardById,
  findCardContainer,
  isFieldMoveReplacement,
  isRequiredFieldMovement,
} from '../../queries';
import { getPendingEmptySlotPlayDestinations } from '../../queries/emptySlotPlay';
import { getFrontLineLimit } from '../../queries/getFrontLineLimit';
import { getPlayerField } from '../../queries/getPlayerField';
import { getPendingFieldReplacementCardIds } from '../../queries/getPendingFieldReplacementCardIds';
import { playCardLogic } from '../../mutators/playCardLogic';
import { resolvePendingAbilityQueue } from '../pendingAbility/resolvePendingAbilityQueue';
import { confirmAbilityTargets } from '../confirmAbilityTargets';
import { resolvePendingPlaySourceZone } from '../../queries';
import { settlePendingPlayCardCost } from '../settlePendingPlayCardCost';
import {
  type FieldDisplacement,
  canPlaceFieldMovement,
  fieldLineNeedsDisplacement,
  markPendingPlayNeedsReplacement,
  replacementRemovalCause,
  requireFrontLineCapacityCorrection,
} from '../../../movement/placement';
import { commitHandPlayWithReplacement } from '../../../moves/main';
import { recordFieldPlacementDisplacement } from '../../../actions/moveToZone';
import { getPendingDeRaidAction, hasLivePendingRaidBase } from '../../../actions/deraid';
import { drainRaidResolution } from './raid/finalizeRaidResolution';
import {
  canCompletePendingPlacement,
  completePendingPlacement,
  recordPendingPlacement,
  setPendingPlacementResult,
} from '../pendingPlacement';

import { placeStagedHandPlay } from '../stagedHandPlay';

export function matchesPendingPlayDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  const current = G.pendingPlayCard?.resolutionDecision;
  // Legacy hand-built states may not carry a pending-play token. Preserve
  // their unguarded move behavior, while requiring an exact token whenever
  // the pending play has one.
  if (!current) return !expectedDecision;
  return (
    !!expectedDecision &&
    current.decisionId === expectedDecision.decisionId &&
    current.revision === expectedDecision.revision
  );
}

function clearPendingPlayAndResolve(
  G: GameState,
  playerId: string,
): ResolutionResult | typeof INVALID_MOVE {
  if (!G.pendingPlayCard) return INVALID_MOVE;
  return (
    completePendingPlacement(G, G.pendingPlayCard, 'aborted', 0) ??
    resolvePendingAbilityQueue(G, playerId)
  );
}

function settleOrResolvePendingPlay(
  G: GameState,
  playerId: string,
): ResolutionResult | typeof INVALID_MOVE | null {
  if (settlePendingPlayCardCost(G, playerId)) {
    return null;
  }

  return clearPendingPlayAndResolve(G, playerId);
}

function resolvePendingPlaySource(G: GameState, cardId: string, fromZone?: string): string {
  const currentZone = findCardContainer(G, cardId)?.zone || fromZone;
  return currentZone || resolvePendingPlaySourceZone(G, cardId, fromZone) || 'resolution';
}

function isSiteFrontLinePlacement(
  G: GameState,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
): boolean {
  return placement === 'frontLine' && optionalCardDefinition(findCardById(G, cardId))?.type === 'site';
}

function canPlacePendingCard(
  G: GameState,
  cardId: string,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): boolean {
  const card = findCardById(G, cardId);
  if (!card) return false;
  if (isFieldMoveReplacement(G.pendingPlayCard)) {
    const pending = G.pendingPlayCard!;
    const deRaid = getPendingDeRaidAction(G, pending);
    if (deRaid && !hasLivePendingRaidBase(G, pending, deRaid)) return false;
    return canPlaceFieldMovement(G, card, playerId, placement, pending.zoneChangeCause);
  }
  return canPlacePendingEffectPlay(G, card, playerId, placement);
}

function canPlacePendingEffectPlay(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): boolean {
  const pending = G.pendingPlayCard;
  const destinations = getPendingEmptySlotPlayDestinations(G, pending);
  if (destinations) return destinations.includes(placement);
  return (
    checkPlayRestrictions(G, card, playerId, placement, {
      playAsRaid: pending?.isRaid,
      playMode: pending?.playMode,
    }) && canEnterFieldZone(G, card, playerId, placement)
  );
}

export function canResolvePendingPlacement(
  G: GameState,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): boolean {
  const pendingPlayCard = G.pendingPlayCard;
  return (
    !!pendingPlayCard &&
    canCompletePendingPlacement(G, pendingPlayCard) &&
    (pendingPlayCard.validDestinations
      ? pendingPlayCard.validDestinations.includes(placement)
      : !pendingPlayCard.replacementProvenance) &&
    !isSiteFrontLinePlacement(G, pendingPlayCard.cardId, placement) &&
    canPlacePendingCard(G, pendingPlayCard.cardId, pendingPlayCard.playerId || playerId, placement)
  );
}

export function canCancelFieldReplacement(G: GameState): boolean {
  const pendingPlayCard = G.pendingPlayCard;
  if (!pendingPlayCard?.targetZone || !canCompletePendingPlacement(G, pendingPlayCard))
    return false;
  if (pendingPlayCard.lineMovementBatch || pendingPlayCard.requiredMovement) return false;
  if (isInvalidPendingMovement(G, pendingPlayCard, pendingPlayCard.targetZone)) return true;
  return (
    !hasCommittedPlacement(G) &&
    pendingPlayCard.zoneChangeCause?.category !== 'battle' &&
    !isRequiredFieldMovement(pendingPlayCard)
  );
}

function hasCommittedPlacement(G: GameState): boolean {
  if (hasCommittedOptionalCost(G)) return true;
  const pending = G.pendingPlayCard;
  const owner = pending?.actionContinuation;
  if (!pending?.targetZone || !owner || pending.cardId !== owner.sourceCardId) return false;
  // The action can own this replacement only after its prerequisite count passed.
  return isCountGatedSelfPlay(
    G.activeResolution?.ability?.actions[owner.actionIndex],
    pending.targetZone,
  );
}

function isCountGatedSelfPlay(
  action: EffectAction | undefined,
  zone: 'frontLine' | 'energyLine',
): boolean {
  return (
    action?.type === 'playCard' &&
    action.target === 'self' &&
    action.destinationZone === zone &&
    action.executeIfCount !== undefined
  );
}

function isInvalidPendingMovement(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  zone: 'frontLine' | 'energyLine',
): boolean {
  return (
    isFieldMoveReplacement(pending) &&
    !canPlacePendingCard(G, pending.cardId, pending.playerId, zone)
  );
}

function getPendingPlayOptions(
  resting: boolean,
  triggerOnPlayed: boolean,
  destinationZone: string | undefined,
  zoneChangeCause: NonNullable<GameState['pendingPlayCard']>['zoneChangeCause'],
  originalPlayMode: NonNullable<GameState['pendingPlayCard']>['originalPlayMode'],
) {
  return {
    restForDuration: resting ? 1 : 0,
    triggerOnPlayed,
    destinationZone,
    ...(zoneChangeCause ? { zoneChangeCause } : {}),
    ...(originalPlayMode ? { playMode: originalPlayMode } : {}),
  };
}

export function orchestrateConfirmAbilityTargets(G: GameState, playerId: string) {
  return confirmAbilityTargets(G, playerId);
}

export function resolveCardPlacement(
  G: GameState,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): ResolutionResult | 'NEEDS_REPLACEMENT' | typeof INVALID_MOVE {
  if (!G.pendingPlayCard) return INVALID_MOVE;
  if (!canCompletePendingPlacement(G, G.pendingPlayCard)) return INVALID_MOVE;
  if (!canResolvePendingPlacement(G, playerId, placement)) {
    const pending = G.pendingPlayCard;
    if (
      pending.validDestinations?.includes(placement) &&
      isInvalidPendingMovement(G, pending, placement)
    ) {
      return abortPendingMovement(G, pending);
    }
    setPendingPlacementResult(G, 0);
    return INVALID_MOVE;
  }
  const targetPlayerId = G.pendingPlayCard.playerId || playerId;
  if (G.pendingPlayCard.emptySlotsOnly) {
    return placeEmptySlotPlay(G, G.pendingPlayCard, targetPlayerId, placement);
  }

  const field = getPlayerField(G, targetPlayerId);
  if (
    fieldLineNeedsDisplacement(
      G,
      field,
      placement,
      targetPlayerId,
      G.pendingPlayCard.cardId,
      'play',
    )
  ) {
    return markPendingPlayNeedsReplacement(G.pendingPlayCard, placement);
  }

  return placePendingCard(G, G.pendingPlayCard, targetPlayerId, placement);
}

function placeEmptySlotPlay(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  playerId: string,
  line: 'frontLine' | 'energyLine',
): ResolutionResult | typeof INVALID_MOVE {
  return placeStagedHandPlay(G, pending, line) ?? placePendingCard(G, pending, playerId, line);
}

function placePendingCard(
  G: GameState,
  pendingPlayCard: NonNullable<GameState['pendingPlayCard']>,
  targetPlayerId: string,
  placement: 'frontLine' | 'energyLine',
): ResolutionResult | typeof INVALID_MOVE {
  if (isFieldMoveReplacement(pendingPlayCard)) {
    return completeMovementPlacement(G, pendingPlayCard, targetPlayerId, placement);
  }
  const {
    cardId,
    resting,
    fromZone,
    triggerOnPlayed,
    zoneChangeCause,
    originalPlayMode,
    playMode,
  } = pendingPlayCard;
  const sourceZone = resolvePendingPlaySource(G, cardId, fromZone);

  const settleResolution = settleOrResolvePendingPlay(G, targetPlayerId);
  if (settleResolution) {
    return settleResolution;
  }

  const eventCountBefore = G.turnHistory.events.length;
  playCardLogic(
    G,
    targetPlayerId,
    cardId,
    placement,
    sourceZone as 'hand' | 'deck' | 'life' | 'sidelined' | 'resolution' | 'revealed',
    getPendingPlayOptions(
      resting,
      triggerOnPlayed ?? true,
      G.pendingPlayCard!.destinationZoneAfterPlay,
      zoneChangeCause,
      originalPlayMode ?? playMode,
    ),
  );
  const count = recordPendingPlacement(G, pendingPlayCard, placement, eventCountBefore);
  return (
    completePendingPlacement(G, pendingPlayCard, 'placed', count) ??
    resolvePendingAbilityQueue(G, targetPlayerId)
  );
}

export function cancelPendingPlayCard(
  G: GameState,
  playerId: string,
): ResolutionResult | typeof INVALID_MOVE {
  if (hasCommittedPlacement(G)) return INVALID_MOVE;
  if (G.pendingPrePlayEvent) {
    const targetPlayerId = G.pendingPrePlayEvent.playerId || playerId;
    setPendingPlacementResult(G, 0);
    G.pendingPrePlayEvent = undefined;
    G.activeResolution = undefined;
    return resolvePendingAbilityQueue(G, targetPlayerId);
  }

  if (!G.pendingPlayCard) return INVALID_MOVE;

  if (!canCompletePendingPlacement(G, G.pendingPlayCard)) return INVALID_MOVE;
  const targetPlayerId = G.pendingPlayCard.playerId || playerId;
  return (
    completePendingPlacement(G, G.pendingPlayCard, 'cancelled', 0) ??
    resolvePendingAbilityQueue(G, targetPlayerId)
  );
}

function isDeferredHandPlay(pending: NonNullable<GameState['pendingPlayCard']>): boolean {
  return (
    pending.playMode === 'normal' && pending.fromZone === 'hand' && pending.apCostPaid === undefined
  );
}

function appendBatchDisplacement(
  batch: NonNullable<NonNullable<GameState['pendingPlayCard']>['lineMovementBatch']>,
  targetId: string,
  acceptedRemoval?: boolean,
) {
  const updated = { ...batch, removals: [...batch.removals, targetId] };
  if (acceptedRemoval) updated.acceptedRemovalIds = [...(batch.acceptedRemovalIds ?? []), targetId];
  return updated;
}

function resolveBatchFieldReplacement(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  batch: NonNullable<NonNullable<GameState['pendingPlayCard']>['lineMovementBatch']>,
  targetId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const cause = pending.zoneChangeCause;
  if (!cause || !getLineBatchReplacementTargets(G)?.includes(targetId)) return INVALID_MOVE;
  const offer = offerLineOverflowReplacement(G, targetId, acceptedRemoval);
  if (offer) return offer;
  const activeContext = G.activeResolution?.context;
  const context = {
    executeActions,
    resolvingPlayerId: pending.actionContinuation?.resolverPlayerId,
    sourceAbilityId: cause.sourceAbilityId,
    sourceTiming: cause.timing,
    triggerContext: activeContext,
  };
  const result = resolveLineMovementBatch(
    G,
    appendBatchDisplacement(batch, targetId, acceptedRemoval),
    cause,
    context,
  );
  if (typeof result === 'object') return result.status === 'INVALID' ? INVALID_MOVE : result;
  return (
    completePendingPlacement(G, pending, 'placed', result) ??
    resolvePendingAbilityQueue(G, pending.playerId)
  );
}

export function replaceFieldCard(
  G: GameState,
  targetId: string,
  expectedDecision?: ResolutionDecisionToken,
): ResolutionResult | typeof INVALID_MOVE {
  if (!G.pendingPlayCard) return INVALID_MOVE;
  if (!matchesPendingPlayDecision(G, expectedDecision)) return INVALID_MOVE;
  return completeFieldSelection(G, targetId);
}

export function resumeOverflowChoice(
  G: GameState,
  playerId: string,
  expectedDecision?: ResolutionDecisionToken,
  acceptedId?: string,
): ResolutionResult | typeof INVALID_MOVE {
  const active = G.activeResolution;
  const pending = active?.pendingMoveReplacement;
  const overflow = pending?.lineOverflow;
  const targetId = validateLineOverflowChoice(G, playerId, expectedDecision, acceptedId);
  if (!active || !overflow || !targetId) return INVALID_MOVE;
  if (overflow.createdResolution) G.activeResolution = undefined;
  else {
    active.pendingMoveReplacement = undefined;
    active.resolutionDecision = overflow.previousDecision;
  }
  return completeFieldSelection(G, targetId, acceptedId !== undefined);
}

function completeFieldSelection(
  G: GameState,
  targetId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const pending = G.pendingPlayCard;
  if (!pending?.targetZone) return INVALID_MOVE;
  if (pending.correctFrontLineCapacity) {
    return correctFrontLineCapacity(G, pending, targetId, acceptedRemoval);
  }
  if (!canCompletePendingPlacement(G, pending)) return INVALID_MOVE;
  const batch = pending.lineMovementBatch;
  if (batch) return resolveBatchFieldReplacement(G, pending, batch, targetId, acceptedRemoval);
  return completePlacementReplacement(
    G,
    pending.playerId,
    pending.targetZone,
    targetId,
    acceptedRemoval,
  );
}

function completePlacementReplacement(
  G: GameState,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
  targetId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const pending = G.pendingPlayCard!;
  if (!canResolvePendingPlacement(G, playerId, zone)) {
    if (isInvalidPendingMovement(G, pending, zone)) return abortPendingMovement(G, pending);
    return INVALID_MOVE;
  }

  if (!getPendingFieldReplacementCardIds(G, playerId, zone).includes(targetId)) return INVALID_MOVE;

  const offer = offerLineOverflowReplacement(G, targetId, acceptedRemoval);
  if (offer) return offer;
  return isDeferredHandPlay(pending)
    ? replaceForDeferredHandPlay(G, playerId, pending.cardId, zone, targetId, acceptedRemoval)
    : replaceForPendingPlacement(G, playerId, zone, targetId, pending, acceptedRemoval);
}

function correctFrontLineCapacity(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  targetId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const { playerId, cardId } = pending;
  // Older saves can contain an already-satisfied mandatory correction.
  if (getPlayerField(G, playerId).frontLine.length <= getFrontLineLimit(G, playerId)) {
    G.pendingPlayCard = undefined;
    return drainRaidResolution(G, playerId);
  }
  if (!getPendingFieldReplacementCardIds(G, playerId, 'frontLine').includes(targetId)) {
    return INVALID_MOVE;
  }
  const offer = offerLineOverflowReplacement(G, targetId, acceptedRemoval);
  if (offer) return offer;
  const displacement = { cardId: targetId, playerId, zone: 'frontLine' } as const;
  if (
    !displaceFieldCard(G, displacement, { category: 'rule', sourceCardId: cardId }, acceptedRemoval)
  ) {
    return INVALID_MOVE;
  }
  G.pendingPlayCard = undefined;
  return (
    requireFrontLineCapacityCorrection(G, playerId, cardId) ?? drainRaidResolution(G, playerId)
  );
}

function replaceForDeferredHandPlay(
  G: GameState,
  playerId: string,
  cardId: string,
  zone: 'frontLine' | 'energyLine',
  targetId: string,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const result = commitHandPlayWithReplacement(G, playerId, cardId, zone, () => {
    const displacement = { cardId: targetId, playerId, zone };
    const cause = replacementRemovalCause(cardId, playerId, 'normal', undefined);
    if (!displaceFieldCard(G, displacement, cause, acceptedRemoval)) return INVALID_MOVE;
    G.pendingPlayCard = undefined;
  });
  if (result === INVALID_MOVE || 'status' in result) return result;
  return resolvePendingAbilityQueue(G, playerId);
}

// Displacement can invalidate a movement condition. Commit both changes only
// after confirmed arrival, keeping the original state available for replay.
const placementTransaction = new Immer({ autoFreeze: false });

function settleEnergyOverflow(
  G: GameState,
  replacement: PendingMoveReplacement,
  displacement: FieldDisplacement,
  cause: NonNullable<MovedToZoneEvent['zoneChangeCause']>,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const draft = placementTransaction.createDraft(G);
  const pending = draft.pendingPlayCard!;
  const displaced = displaceFieldCard(draft, displacement, cause, acceptedRemoval);
  if (!displaced) {
    placementTransaction.finishDraft(draft);
    return INVALID_MOVE;
  }
  const result = executeMovement(draft, {
    cardId: pending.cardId,
    destination: { zone: 'energyLine' },
    sourceCardId: pending.zoneChangeCause?.sourceCardId,
    cause: pending.zoneChangeCause,
  });
  const arrived = result.kind === 'moved' && result.movement.actualZone === 'energyLine';
  draft.pendingPlayCard = undefined;
  const next = placementTransaction.finishDraft(draft);
  if (!arrived) return resumeFailedEnergyReplacement(G, replacement);
  Object.assign(G, next);
  return finishEnergyReplacement(G, replacement);
}

function replaceForPendingPlacement(
  G: GameState,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
  targetId: string,
  pending: NonNullable<GameState['pendingPlayCard']>,
  acceptedRemoval?: boolean,
): ResolutionResult | typeof INVALID_MOVE {
  const displacement = { cardId: targetId, playerId, zone };
  const cause = replacementRemovalCause(
    pending.cardId,
    playerId,
    pending.originalPlayMode,
    pending.zoneChangeCause,
  );
  if (pending.energyReplacement) {
    return settleEnergyOverflow(G, pending.energyReplacement, displacement, cause, acceptedRemoval);
  }
  const destination = displaceFieldCard(G, displacement, cause, acceptedRemoval, () =>
    recordFieldPlacementDisplacement(G, pending.fieldPlacementContinuation, displacement.cardId),
  );
  if (!destination) return INVALID_MOVE;
  if (pending.placementKind === 'movement' && pending.zoneChangeCause?.category === 'rule') {
    setTurnPhase(G, 'movement');
    (G.turnHistory.cardsMovedBetweenLines ??= []).push(pending.cardId);
  }

  const {
    cardId,
    resting,
    fromZone,
    triggerOnPlayed,
    zoneChangeCause,
    originalPlayMode,
    playMode,
  } = pending;
  const sourceZone = resolvePendingPlaySource(G, cardId, fromZone);

  const settleResolution = settleOrResolvePendingPlay(G, playerId);
  if (settleResolution) return settleResolution;
  return finishReplacementPlay(
    G,
    playerId,
    cardId,
    zone,
    sourceZone,
    resting,
    triggerOnPlayed,
    zoneChangeCause,
    originalPlayMode ?? playMode,
  );
}

function finishReplacementPlay(
  G: GameState,
  playerId: string,
  cardId: string,
  zone: 'frontLine' | 'energyLine',
  sourceZone: string,
  resting: boolean,
  triggerOnPlayed: boolean | undefined,
  zoneChangeCause: MovedToZoneEvent['zoneChangeCause'],
  originalPlayMode: NonNullable<GameState['pendingPlayCard']>['originalPlayMode'],
): ResolutionResult | typeof INVALID_MOVE {
  const pendingPlayCard = G.pendingPlayCard!;
  if (isFieldMoveReplacement(pendingPlayCard)) {
    return completeMovementPlacement(G, pendingPlayCard, playerId, zone);
  }
  const eventCountBefore = G.turnHistory.events.length;
  playCardLogic(
    G,
    playerId,
    cardId,
    zone,
    sourceZone as
      | 'hand'
      | 'deck'
      | 'life'
      | 'sidelined'
      | 'frontLine'
      | 'energyLine'
      | 'resolution'
      | 'revealed',
    getPendingPlayOptions(
      resting,
      triggerOnPlayed ?? true,
      undefined,
      zoneChangeCause,
      originalPlayMode,
    ),
  );
  const count = recordPendingPlacement(G, pendingPlayCard, zone, eventCountBefore);
  return (
    completePendingPlacement(G, pendingPlayCard, 'placed', count) ??
    resolvePendingAbilityQueue(G, playerId)
  );
}

function completeMovementPlacement(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
): ResolutionResult | typeof INVALID_MOVE {
  const eventCountBefore = G.turnHistory.events.length;
  const cause = pending.zoneChangeCause;
  const result = moveCardInGameState(
    G,
    pending.cardId,
    zone,
    cause?.sourceCardId,
    undefined,
    cause,
  );
  if (result) return result;
  const count = recordPendingPlacement(G, pending, zone, eventCountBefore);
  return (
    completePendingPlacement(G, pending, 'placed', count) ?? resolvePendingAbilityQueue(G, playerId)
  );
}

export function cancelFieldReplacement(
  G: GameState,
  expectedDecision?: ResolutionDecisionToken,
): ResolutionResult | typeof INVALID_MOVE {
  if (!matchesPendingPlayDecision(G, expectedDecision) || !canCancelFieldReplacement(G)) {
    return INVALID_MOVE;
  }
  const pending = G.pendingPlayCard!;
  if (isInvalidPendingMovement(G, pending, pending.targetZone!))
    return abortPendingMovement(G, pending);
  if (isDeferredHandPlay(pending)) {
    return (
      completePendingPlacement(G, pending, 'cancelled', 0) ?? {
        status: 'COMPLETE',
        playerId: pending.playerId,
      }
    );
  }
  const outcome = !G.activeResolution || pending.fieldPlacementContinuation ? 'retry' : 'cancelled';
  return (
    completePendingPlacement(G, pending, outcome, 0) ??
    resolvePendingAbilityQueue(G, pending.playerId)
  );
}

function abortPendingMovement(G: GameState, pending: NonNullable<GameState['pendingPlayCard']>) {
  return (
    completePendingPlacement(G, pending, 'aborted', 0) ??
    resolvePendingAbilityQueue(G, pending.playerId)
  );
}
