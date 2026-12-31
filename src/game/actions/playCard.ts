import { optionalCardDefinition, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { CardInstance, GameState, PlayCardAction, ZoneChangeCause } from '@core-types';
import { playCardLogic } from '../effectResolver/mutators/playCardLogic';
import {
  findCardById,
  findCardContainer,
  getEffectPlayValidDestinations,
  getEffectiveActionValue,
  getPlayerField,
  hasRaidTargets,
  checkPlayRestrictions,
  resolveTargetIds,
} from '../effectResolver/queries';
import { ResolverContext, ResolutionResult } from '../effectResolver/types';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import {
  capturePlacementAction,
  bindInterruptedPlacement,
} from '../effectResolver/logic/pendingPlacement';
import { getEmptySlotPlayDestinations } from '../effectResolver/queries/emptySlotPlay';
import { canUseEffectRaid } from '../effectResolver/queries/effectRaid';
import { canUseEventFromHandByEffect } from '../effectResolver/queries/canPlayCard';
import { getPlayTargetPlayerId } from '../effectResolver/queries/getPlayTargetPlayerId';
import { getSavedActionResult } from './saveActionResult';
import {
  appendSavedPlayResult,
  getActiveSavedResultOwner,
  initializeCompletedActionResult,
} from './saveActionResult';

function getPlayableCardInfo(G: GameState, cardId: string, playerId: string) {
  const cardInfo = findCardContainer(G, cardId);
  if (!cardInfo || cardInfo.playerId !== playerId) return null;

  const { container } = cardInfo;
  const cardIndex = container.findIndex((c: CardInstance) => c.gameCardId === cardId);
  if (cardIndex === -1) return null;

  return cardInfo;
}

function resolveImmediatePlayDestination(
  G: GameState,
  cardId: string,
  playerId: string,
  destinationZone: string,
  destinationZoneAfterPlay?: string,
): { line?: 'frontLine' | 'energyLine'; cleanupZone?: string } | undefined {
  const card = findCardById(G, cardId);
  if (!card) return undefined;
  if (destinationZone === 'frontLine' || destinationZone === 'energyLine') {
    if (
      !checkPlayRestrictions(G, card, playerId, destinationZone, {
        playAsRaid: false,
        playMode: 'effect',
      })
    ) {
      return undefined;
    }
    return { line: destinationZone, cleanupZone: destinationZoneAfterPlay };
  }
  if (resolveCardDefinition(card).type === 'event') return { cleanupZone: destinationZoneAfterPlay ?? destinationZone };
}

function getPendingPlayAuthoredFields(
  G: GameState,
  action: PlayCardAction,
  isRaid: boolean,
): Pick<
  NonNullable<GameState['pendingPlayCard']>,
  'saveResultAs' | 'savedResultOwner' | 'raidProducerActionIndex' | 'playStateByLine'
> {
  return {
    ...(action.playStateByLine ? { playStateByLine: { ...action.playStateByLine } } : {}),
    ...(isRaid ? { raidProducerActionIndex: G.activeResolution?.actionIndex ?? 0 } : {}),
    ...(action.saveResultAs
      ? { saveResultAs: action.saveResultAs, savedResultOwner: getActiveSavedResultOwner(G) }
      : {}),
  };
}

function getPendingOriginalSourceZone(
  G: GameState,
  cardId: string,
  sourceZone: string,
  action: PlayCardAction,
): string {
  return getOriginalSourceZone(G, cardId, sourceZone, action.target === 'lastMovedCard');
}

function finishImmediatePlay(
  G: GameState,
  result: boolean | ResolutionResult,
  cardId: string,
  saveResultAs: string | undefined,
  eventStart: number,
  placement: Pick<
    NonNullable<GameState['pendingPlayCard']>,
    'resting' | 'triggerOnPlayed' | 'originalSourceZone' | 'destinationZoneAfterPlay'
  >,
): number | ResolutionResult {
  if (
    G.turnHistory.events
      .slice(eventStart)
      .some((event) => event.type === 'playedCard' && event.cardId === cardId)
  ) {
    appendSavedPlayResult(G, saveResultAs, cardId, eventStart);
    return typeof result === 'object' ? result : 1;
  }
  if (typeof result !== 'object') return 0;
  const pending = G.pendingPlayCard;
  if (pending?.cardId === cardId) {
    Object.assign(pending, placement);
    if (saveResultAs) {
      pending.saveResultAs = saveResultAs;
      pending.savedResultOwner = getActiveSavedResultOwner(G);
    }
  }
  return result;
}

function handleImmediatePlay(
  G: GameState,
  action: PlayCardAction,
  cardId: string,
  sourceZone: string,
  sourceCardId: string,
  playerId: string,
  isResting: boolean,
  ctx?: ResolverContext,
): number | ResolutionResult {
  const {
    destinationZone,
    destinationZoneAfterPlay,
    triggerOnPlayed = true,
    saveResultAs,
  } = action;
  if (!destinationZone) return 0;
  const destination = resolveImmediatePlayDestination(
    G,
    cardId,
    playerId,
    destinationZone,
    destinationZoneAfterPlay,
  );
  if (!destination) return 0;
  const { line, cleanupZone } = destination;
  const originalSourceZone = getOriginalSourceZone(
    G,
    cardId,
    sourceZone,
    action.target === 'lastMovedCard',
  );
  const zoneChangeCause = buildEffectPlayCause(G, sourceCardId, playerId, ctx);
  const eventStart = G.turnHistory.events.length;
  const result = playCardLogic(G, playerId, cardId, line, sourceZone, {
    restForDuration: isResting ? 1 : 0,
    playStateByLine: action.playStateByLine,
    triggerOnPlayed,
    destinationZone: cleanupZone,
    originalSourceZone,
    playMode: 'effect',
    zoneChangeCause,
  });
  return finishImmediatePlay(G, result, cardId, saveResultAs, eventStart, {
    resting: isResting,
    triggerOnPlayed,
    originalSourceZone,
    destinationZoneAfterPlay: cleanupZone,
  });
}

function buildEffectPlayCause(
  G: GameState,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): ZoneChangeCause {
  return {
    category: 'ability',
    sourceCardId,
    sourcePlayerId: ctx?.resolvingPlayerId ?? playerId,
    sourceAbilityId: ctx?.triggerContext?.specificAbilityId ?? G.activeResolution?.ability?.id,
  };
}

function getPlacementFields(
  G: GameState,
  card: CardInstance,
  playerId: string,
  action: PlayCardAction,
  isRaid: boolean,
  autoPlacement: 'frontLine' | 'energyLine' | undefined,
  remainingCardIds: string[],
  resting: boolean,
) {
  if (!action.emptySlotsOnly) {
    return {
      autoPlacement,
      validDestinations: getEffectPlayValidDestinations(G, card, playerId, isRaid, autoPlacement),
    };
  }
  const fixedLine = getFieldLineDestination(action);
  return {
    autoPlacement: fixedLine,
    emptySlotsOnly: true as const,
    validDestinations: getEmptySlotPlayDestinations(
      G,
      playerId,
      [card.gameCardId, ...remainingCardIds],
      { resting, playStateByLine: action.playStateByLine },
      fixedLine,
    ),
  };
}

function getOnPlayedBatch(
  G: GameState,
  action: PlayCardAction,
  card: CardInstance,
  isRaid: boolean,
  remainingCardIds: string[],
): Pick<NonNullable<GameState['pendingPlayCard']>, 'onPlayedBatch'> {
  const isUnitBatch =
    !isRaid &&
    !action.raid &&
    action.entryMode !== 'playOrRaid' &&
    resolveCardDefinition(card).type !== 'event' &&
    remainingCardIds.length > 0 &&
    remainingCardIds.every((id) => optionalCardDefinition(findCardById(G, id))?.type !== 'event');
  // Empty-slot groups use the batch marker to stage placements even when When Played is suppressed.
  return isUnitBatch && (action.emptySlotsOnly || action.triggerOnPlayed !== false)
    ? { onPlayedBatch: [] }
    : {};
}

function queuePendingPlay(
  G: GameState,
  card: CardInstance,
  cardId: string,
  sourceZone: string,
  playerId: string,
  action: PlayCardAction,
  resting: boolean,
  isRaid: boolean,
  autoPlacement?: 'frontLine' | 'energyLine',
  remainingCardIds: string[] = [],
  zoneChangeCause?: ZoneChangeCause,
) {
  const replacementProvenance = G.activeResolution?.replacementProvenance;
  G.pendingPlayCard = {
    cardId,
    resting,
    playerId,
    playMode: 'effect',
    fromZone: sourceZone,
    originalSourceZone: getPendingOriginalSourceZone(G, cardId, sourceZone, action),
    ...(zoneChangeCause ? { zoneChangeCause } : {}),
    isRaid,
    ...(action.entryMode ? { entryMode: action.entryMode } : {}),
    effectRaid: captureEffectRaid(G, action, zoneChangeCause),
    ignoreEnergy: action.restrictions?.ignoreEnergy,
    ignoreAp: action.restrictions?.ignoreAp,
    destinationZoneAfterPlay: action.destinationZoneAfterPlay,
    paySelectedCardCost: action.paySelectedCardCost,
    ...(!action.paySelectedCardCost ? { apCostPaid: 0 } : {}),
    triggerOnPlayed: action.triggerOnPlayed,
    ...getPendingPlayAuthoredFields(G, action, isRaid),
    savedResultKey: action.target === 'savedResult' ? action.resultKey : undefined,
    remainingCardIds,
    ...getPlacementFields(
      G,
      card,
      playerId,
      action,
      isRaid,
      autoPlacement,
      remainingCardIds,
      resting,
    ),
    ...getOnPlayedBatch(G, action, card, isRaid, remainingCardIds),
    resolutionDecision: createResolutionDecision(),
    ...(replacementProvenance ? { replacementProvenance: { ...replacementProvenance } } : {}),
  };
}

function getOriginalSourceZone(
  G: GameState,
  cardId: string,
  fallback: string,
  preserveLastMovedSource: boolean,
): string {
  return preserveLastMovedSource && G.activeResolution?.lastMovedCardId === cardId
    ? (G.activeResolution.lastMovedCardSourceZone ?? fallback)
    : fallback;
}

function captureEffectRaid(G: GameState, action: PlayCardAction, cause?: ZoneChangeCause) {
  if (!action.raidOptions) return undefined;
  if (action.raidOptions.baseTarget === 'choice') {
    return {
      baseTarget: 'choice' as const,
      nameLimitKey: action.raidOptions.nameLimitKey,
      bpBonus: action.raidOptions.bpBonus,
    };
  }
  if (action.raidOptions.baseTarget === 'savedResult') {
    const baseCardIds = getSavedActionResult(G, action.raidOptions.baseResultKey);
    if (baseCardIds.length !== 1) return undefined;
    const [baseCardId] = baseCardIds;
    return {
      baseCardId,
      nameLimitKey: action.raidOptions.nameLimitKey,
      bpBonus: action.raidOptions.bpBonus,
    };
  }
  const baseCardId = cause?.sourceCardId ?? G.activeResolution?.sourceCardId;
  if (!baseCardId) return undefined;
  return {
    baseCardId,
    nameLimitKey: action.raidOptions.nameLimitKey,
    bpBonus: action.raidOptions.bpBonus,
  };
}

function getFieldLineDestination(action: PlayCardAction): 'frontLine' | 'energyLine' | undefined {
  return action.destinationZone === 'frontLine' || action.destinationZone === 'energyLine'
    ? action.destinationZone
    : undefined;
}

function shouldQueueRaidPlay(
  G: GameState,
  card: CardInstance,
  playerId: string,
  action: PlayCardAction,
): boolean {
  if (!action.raid) return false;

  const field = getPlayerField(G, playerId);
  return hasRaidTargets(field, card, { G, playerId }).length > 0;
}

type PlayableCardQueueContext = {
  G: GameState;
  action: PlayCardAction;
  card: CardInstance;
  cardInfo: NonNullable<ReturnType<typeof getPlayableCardInfo>>;
  cardId: string;
  targetPlayerId: string;
  isResting: boolean;
  remainingCardIds: string[];
  zoneChangeCause: ZoneChangeCause;
};

function queueSpecialPlayableCard({
  G,
  action,
  card,
  cardInfo,
  cardId,
  targetPlayerId,
  isResting,
  remainingCardIds,
  zoneChangeCause,
}: PlayableCardQueueContext): boolean {
  const isRaid = shouldQueueRaidPlay(G, card, targetPlayerId, action);
  const isUnitPlayBatch = !action.raid && resolveCardDefinition(card).type !== 'event' && remainingCardIds.length > 0;
  const autoPlacement =
    action.target === 'opponentDecision' || isUnitPlayBatch
      ? getFieldLineDestination(action)
      : undefined;
  if (!isRaid && !autoPlacement) return false;

  queuePendingPlay(
    G,
    card,
    cardId,
    cardInfo.zone,
    targetPlayerId,
    action,
    isResting,
    isRaid,
    autoPlacement,
    remainingCardIds,
    zoneChangeCause,
  );
  return true;
}

function queueDefaultPlayableCard({
  G,
  card,
  cardId,
  cardInfo,
  targetPlayerId,
  action,
  isResting,
  remainingCardIds,
  zoneChangeCause,
}: PlayableCardQueueContext): number {
  queuePendingPlay(
    G,
    card,
    cardId,
    cardInfo.zone,
    targetPlayerId,
    action,
    isResting,
    false,
    undefined,
    remainingCardIds,
    zoneChangeCause,
  );
  return 0;
}

function executePlayableCard(
  G: GameState,
  action: PlayCardAction,
  card: CardInstance,
  cardInfo: NonNullable<ReturnType<typeof getPlayableCardInfo>>,
  sourceCardId: string,
  targetPlayerId: string,
  isResting: boolean,
  ctx?: ResolverContext,
  remainingCardIds: string[] = [],
): number | ResolutionResult {
  const cardId = card.gameCardId;
  const zoneChangeCause = buildEffectPlayCause(G, sourceCardId, targetPlayerId, ctx);
  const queueContext: PlayableCardQueueContext = {
    G,
    action,
    card,
    cardInfo,
    cardId,
    targetPlayerId,
    isResting,
    remainingCardIds,
    zoneChangeCause,
  };
  if (queueSpecialPlayableCard(queueContext)) return 0;

  if (action.destinationZone) {
    return handleImmediatePlay(
      G,
      action,
      cardId,
      cardInfo.zone,
      sourceCardId,
      targetPlayerId,
      isResting,
      ctx,
    );
  }

  return queueDefaultPlayableCard(queueContext);
}

function canExecuteSelectedPlay(
  G: GameState,
  action: PlayCardAction,
  card: CardInstance,
  cardInfo: NonNullable<ReturnType<typeof getPlayableCardInfo>>,
  playerId: string,
  sourceCardId: string,
): boolean {
  if (!canUseEffectRaid(G, card, action, playerId, sourceCardId)) return false;
  if (action.playStateByLine && resolveCardDefinition(card).type === 'event') return false;
  if (resolveCardDefinition(card).type !== 'event' || cardInfo.zone !== 'hand') return true;
  const field = getPlayerField(G, cardInfo.playerId);
  return canUseEventFromHandByEffect(
    G,
    field,
    card,
    cardInfo.playerId,
    action.restrictions?.ignoreEnergy,
  );
}

export const playCardHandler = (
  G: GameState,
  action: PlayCardAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId, ctx?.triggerContext);
  initializeCompletedActionResult(G, action.saveResultAs, 'play');
  if (targetIds.length === 0) return 0;

  const targetPlayerId = getPlayTargetPlayerId(G, action, playerId);
  const [cardId, ...remainingCardIds] = targetIds;
  const cardInfo = getPlayableCardInfo(G, cardId, targetPlayerId);
  if (!cardInfo) return 0;
  const card = cardInfo.container.find((c: CardInstance) => c.gameCardId === cardId);
  if (!card) return 0;
  if (!canExecuteSelectedPlay(G, action, card, cardInfo, playerId, sourceCardId)) return 0;

  const effectiveValue = getEffectiveActionValue(
    G,
    action,
    sourceCardId,
    playerId,
    ctx?.triggerContext,
  );
  const isResting = (effectiveValue ?? action.playState) === 'resting';

  const continuation = capturePlacementAction(G, 'playCard');
  const result = executePlayableCard(
    G,
    action,
    card,
    cardInfo,
    sourceCardId,
    targetPlayerId,
    isResting,
    ctx,
    remainingCardIds,
  );

  bindInterruptedPlacement(G, continuation, cardId, result);
  return result;
};
