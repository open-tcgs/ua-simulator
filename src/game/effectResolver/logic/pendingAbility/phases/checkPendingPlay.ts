import { optionalCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { GameState } from '@core-types';
import { ResolutionResult } from '../../../types';
import {
  canEnterFieldZone,
  findCardById,
  findCardContainer,
  getEffectPlayValidDestinations,
  resolvePendingPlaySourceZone,
} from '../../../queries';
import { getPendingEmptySlotPlayDestinations } from '../../../queries/emptySlotPlay';
import { playCardLogic } from '../../../mutators/playCardLogic';
import { isFieldMoveReplacement } from '../../../queries/isFieldMoveReplacement';
import { settlePendingPlayCardCost } from '../../settlePendingPlayCardCost';
import { appendPendingSavedActionResult } from '../../../../actions/saveActionResult';
import {
  getLegalRaidTargetIds,
  orchestrateRaidTarget,
} from '../../../logic/abilityMoves/raid/orchestrateRaidTarget';
import {
  canCompletePendingPlacement,
  completePendingPlacement,
  recordPendingPlacement,
  retainPendingPlayOnOverflow,
  setPendingPlacementResult,
} from '../../pendingPlacement';

function getPendingEventCardId(G: GameState): string | undefined {
  const cardId = G.pendingPlayCard?.cardId;
  if (!cardId) return undefined;
  const pendingCard = findCardById(G, cardId);
  return optionalCardDefinition(pendingCard)?.type === 'event' ? cardId : undefined;
}

function resolvePendingEventSourceZone(G: GameState, cardId: string): string {
  const fromZone = G.pendingPlayCard?.fromZone;
  const currentZone = findCardContainer(G, cardId)?.zone || fromZone;
  return currentZone || resolvePendingPlaySourceZone(G, cardId, fromZone) || 'resolution';
}

function hasPlayedEventReceipt(
  G: GameState,
  cardId: string,
  playerId: string,
  eventCountBefore: number,
): boolean {
  return G.turnHistory.events
    .slice(eventCountBefore)
    .some(
      (event) =>
        event.type === 'playedCard' && event.cardId === cardId && event.playerId === playerId,
    );
}

function recordPendingEventResult(
  G: GameState,
  pendingPlayCard: NonNullable<GameState['pendingPlayCard']>,
  playerId: string,
  eventCountBefore: number,
): number {
  if (!hasPlayedEventReceipt(G, pendingPlayCard.cardId, playerId, eventCountBefore)) {
    setPendingPlacementResult(G, 0);
    return 0;
  }
  if (G.activeResolution) G.activeResolution.lastActionResultCount = 1;
  appendPendingSavedActionResult(G, pendingPlayCard, pendingPlayCard.cardId, eventCountBefore);
  return 1;
}

function autoResolvePendingEventPlay(G: GameState, playerId: string): ResolutionResult | void {
  const cardId = getPendingEventCardId(G);
  if (!cardId || !G.pendingPlayCard) return;

  const pendingPlayCard = G.pendingPlayCard;
  const targetPlayerId = pendingPlayCard.playerId || playerId;
  if (!settlePendingPlayCardCost(G, targetPlayerId)) {
    return completePendingPlacement(G, pendingPlayCard, 'aborted', 0);
  }
  const eventCountBefore = G.turnHistory.events.length;
  const result = playCardLogic(
    G,
    targetPlayerId,
    cardId,
    'frontLine',
    resolvePendingEventSourceZone(G, cardId) as never,
    {
      triggerOnPlayed: pendingPlayCard.triggerOnPlayed ?? true,
      destinationZone: pendingPlayCard.destinationZoneAfterPlay,
      apCostPaid: pendingPlayCard.apCostPaid,
      playMode: pendingPlayCard.playMode,
      originalSourceZone: pendingPlayCard.originalSourceZone,
      zoneChangeCause: pendingPlayCard.zoneChangeCause,
    },
  );

  if (result && typeof result === 'object' && 'status' in result) {
    recordPendingEventResult(G, pendingPlayCard, targetPlayerId, eventCountBefore);
    return result;
  }

  const count = recordPendingEventResult(G, pendingPlayCard, targetPlayerId, eventCountBefore);
  return completePendingPlacement(G, pendingPlayCard, 'placed', count);
}

function resolvePendingPlacementSourceZone(G: GameState, cardId: string): string {
  const fromZone = G.pendingPlayCard?.fromZone;
  const currentZone = findCardContainer(G, cardId)?.zone || fromZone;
  return currentZone || resolvePendingPlaySourceZone(G, cardId, fromZone) || 'resolution';
}

function getAutoPlacementPendingUnit(G: GameState) {
  const pendingPlayCard = G.pendingPlayCard;
  const placement = pendingPlayCard?.autoPlacement;
  const cardId = pendingPlayCard?.cardId;
  if (!pendingPlayCard || !placement || !cardId || pendingPlayCard.isRaid) {
    return null;
  }

  return { pendingPlayCard, placement, cardId };
}

function canAutoPlacePendingUnit(
  G: GameState,
  cardId: string,
  playerId: string,
  placement: 'frontLine' | 'energyLine',
): boolean {
  const card = findCardById(G, cardId);
  if (!card) return false;
  if (G.pendingPlayCard?.validDestinations) {
    return getEffectPlayValidDestinations(G, card, playerId, false, placement).includes(placement);
  }
  return canEnterFieldZone(G, card, playerId, placement);
}

function playPendingAutoPlacedUnit(
  G: GameState,
  targetPlayerId: string,
  cardId: string,
  placement: 'frontLine' | 'energyLine',
  pendingPlayCard: NonNullable<GameState['pendingPlayCard']>,
) {
  return playCardLogic(
    G,
    targetPlayerId,
    cardId,
    placement,
    resolvePendingPlacementSourceZone(G, cardId) as never,
    {
      restForDuration: pendingPlayCard.resting ? 1 : 0,
      triggerOnPlayed: pendingPlayCard.triggerOnPlayed ?? true,
      destinationZone: pendingPlayCard.destinationZoneAfterPlay,
      apCostPaid: pendingPlayCard.apCostPaid,
      playMode: pendingPlayCard.playMode,
      ...(pendingPlayCard.zoneChangeCause
        ? { zoneChangeCause: pendingPlayCard.zoneChangeCause }
        : {}),
    },
  );
}

function autoResolvePendingPlacedUnit(G: GameState, playerId: string): ResolutionResult | void {
  const pendingUnit = getAutoPlacementPendingUnit(G);
  if (!pendingUnit) return;

  const { pendingPlayCard, placement, cardId } = pendingUnit;
  const targetPlayerId = pendingPlayCard.playerId || playerId;
  if (!canAutoPlacePendingUnit(G, cardId, targetPlayerId, placement)) {
    if (pendingPlayCard.validDestinations) {
      return completePendingPlacement(G, pendingPlayCard, 'placed', 0);
    }
    setPendingPlacementResult(G, 0);
    return { status: 'INVALID', playerId: targetPlayerId };
  }
  if (!settlePendingPlayCardCost(G, targetPlayerId)) {
    return completePendingPlacement(G, pendingPlayCard, 'aborted', 0);
  }

  const eventCountBefore = G.turnHistory.events.length;
  const result = playPendingAutoPlacedUnit(G, targetPlayerId, cardId, placement, pendingPlayCard);

  if (result && typeof result === 'object' && 'status' in result) {
    retainPendingPlayOnOverflow(G, pendingPlayCard, result);
    return result;
  }

  const count = recordPendingPlacement(G, pendingPlayCard, placement, eventCountBefore);
  return completePendingPlacement(G, pendingPlayCard, 'placed', count);
}

function getCapturedPendingRaid(G: GameState) {
  const pending = G.pendingPlayCard;
  if (!pending?.isRaid || pending.playMode !== 'effect') return;
  const capture = pending.effectRaid;
  if (!capture || !('baseCardId' in capture)) return;
  return { pending, baseCardId: capture.baseCardId };
}

function clearInvalidCapturedRaid(G: GameState): void {
  setPendingPlacementResult(G, 0);
  G.pendingPlayCard = undefined;
}

function normalizeCapturedRaidResult(
  G: GameState,
  playerId: string,
  result: ReturnType<typeof orchestrateRaidTarget>,
): ResolutionResult | void {
  if (result === 'NEEDS_REPLACEMENT') {
    return { status: 'WAITING_FOR_INPUT', stage: 'pickFieldReplacement', playerId };
  }
  if (result === 'INVALID_MOVE') {
    clearInvalidCapturedRaid(G);
    return;
  }
  // Normal finalization commits buffered triggers before the nested resolver
  // hits its re-entry guard. COMPLETE belongs to this subaction; the already-
  // running outer queue must continue into the newly committed on-play work.
  return result.status === 'COMPLETE' ? undefined : result;
}

function autoResolveCapturedRaid(G: GameState, playerId: string): ResolutionResult | void {
  const captured = getCapturedPendingRaid(G);
  if (!captured) return;
  const { pending, baseCardId } = captured;
  const raidPlayerId = pending.playerId || playerId;
  if (!getLegalRaidTargetIds(G, raidPlayerId).includes(baseCardId)) {
    clearInvalidCapturedRaid(G);
    return;
  }
  return normalizeCapturedRaidResult(
    G,
    raidPlayerId,
    orchestrateRaidTarget(
      G,
      raidPlayerId,
      baseCardId,
      G.activeResolution?.turnPlayerId ?? raidPlayerId,
      pending.resolutionDecision,
    ),
  );
}

function skipBlockedEmptySlotPlay(G: GameState): void {
  const pending = G.pendingPlayCard;
  const destinations = getPendingEmptySlotPlayDestinations(G, pending);
  if (!pending || destinations?.length !== 0) return;
  completePendingPlacement(G, pending, pending.stagedHandPlays?.length ? 'aborted' : 'placed', 0);
}

function resolveAutomaticPendingPlay(G: GameState, playerId: string): ResolutionResult | void {
  const resolvers = [
    skipBlockedEmptySlotPlay,
    autoResolvePendingEventPlay,
    autoResolvePendingPlacedUnit,
    autoResolveCapturedRaid,
  ];
  let pending = G.pendingPlayCard;
  while (pending) {
    for (const resolve of resolvers) {
      const result = resolve(G, playerId);
      if (result || !G.pendingPlayCard) return result;
      if (G.pendingPlayCard !== pending) break;
    }
    if (G.pendingPlayCard === pending) return;
    pending = G.pendingPlayCard;
  }
}

/**
 * Interrupt: Checks if there is a pending card placement (e.g. from playing a card
 * or after choosing a replacement target).
 *
 * Returns a ResolutionResult if an interrupt is needed, otherwise void.
 */
export function handleCheckPendingPlay(G: GameState, playerId: string): ResolutionResult | void {
  if (G.pendingPlayCard) {
    if (!canCompletePendingPlacement(G, G.pendingPlayCard)) {
      return { status: 'INVALID', playerId: G.pendingPlayCard.playerId };
    }
    const automaticResult = isFieldMoveReplacement(G.pendingPlayCard)
      ? undefined
      : resolveAutomaticPendingPlay(G, playerId);
    if (automaticResult) return automaticResult;
    if (!G.pendingPlayCard) return;

    const pendingPlayerId = G.pendingPlayCard.playerId || playerId;
    if (G.pendingPlayCard.targetZone) {
      return {
        status: 'WAITING_FOR_INPUT',
        stage: 'pickFieldReplacement',
        playerId: pendingPlayerId,
      };
    }
    const targetStage = G.pendingPlayCard.isRaid ? 'pickRaidTarget' : 'resolveAbilities';
    return { status: 'WAITING_FOR_INPUT', stage: targetStage, playerId: pendingPlayerId };
  }
}
