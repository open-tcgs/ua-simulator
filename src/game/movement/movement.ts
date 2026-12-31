import { getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import { cardStorage } from './cardStorage';
import { setTurnPhase } from '../turnPhase';
import { getFrontLineLimitForProjectedLines } from '../effectResolver/queries/getFrontLineLimit';
import type { PendingLineMovementBatch } from '../../types/gameState/resolution/pendingPlayCard';
import { handLimitSourceId } from './ruleTransfers';
import type { MovedToZoneEvent } from '../../types/gameEvent/movedToZone';
import type {
  AttachmentRequest,
  BattleDefeatRequest,
  MovementRequest,
  MovementResult,
  MovementLifecycleInput,
  MovementPreviousState,
  PlayPlacementRequest,
  PlayPlacementResult,
  PlayStagingRequest,
  PlayStagingResult,
  RaidBaseDetachmentRequest,
  ResolutionTransferRequest,
  SwapRequest,
  SwapResult,
} from './contracts';
import type { SidelinedEvent } from '../../types/gameEvent/sidelined';
import {
  captureFormerUnderCardHost,
  captureUnderCardDeparture,
  type FormerUnderCardHost,
} from './underCardDeparture';
import type { FieldZone } from '../../types/gameState/field';
import type { CardLocation } from '../../types/gameState/cardLocation';
import { getDepartureReplacement } from '../effectResolver/queries/getDepartureReplacement';
import { scheduleAttackPhaseEndSideline } from '../effectResolver/mutators/scheduleAttackPhaseEndSideline';
import { findDoesNotLeaveReplacement } from '../effectResolver/queries/findDoesNotLeaveReplacement';
import type {
  CardAbility,
  CardsUnder,
  CardVisibility,
  EffectAction,
  Field,
  GameState,
  ZoneChangeCause,
} from '@core-types';
import type { CardInstance } from '../atoms/runtimeCard';
import { ResolutionResult, ResolverContext } from '../effectResolver/types';
import {
  findCardContainer,
  findCardById,
  getPlayerField,
  getOpponentField,
  getAttacker,
  conditionsMet,
  getPower,
  getEffectiveRequiredEnergy,
  getTurnPlayerId,
} from '../effectResolver/queries';
import { isPassiveAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import { canMoveCardToZone } from '../effectResolver/queries/canMoveCardToZone';
import { recordMovedToZoneEvent, snapshotCardIdentity } from './events';
import { captureCardLabel } from '../gameLogCards';
import { getLegalSwapPair, getSwapPosition } from '../effectResolver/queries/swap';
import { getLineMoveOption } from '../effectResolver/queries/lineMove';
import { updateEnergyAvailable } from '../effectResolver/mutators/updateEnergyAvailable';
import { getSidelineEntryAbilityIds } from './sidelineEntry';
import { markAbilityUsed } from '../effectResolver/mutators/markAbilityUsed';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import {
  refreshTopDeckVisibility,
  setCardVisibilityPublic,
  setCardVisibilityForZone,
} from '../visibility';
import { placeCardsInDeck } from './piles';
import {
  getAllAbilities,
  isCardAbilitiesSuppressed,
  isCardBaseSuppressed,
} from '../selectors/cardRuntime';
import {
  canAttachCardUnder,
  clearRaidBaseLink,
  clearStaleRaidBaseOnFieldEntry,
  deferredSidelineHost,
  extractPrivateGroupChildren,
  getAttachmentHost,
  handleStackSplitting,
  removeDepartingRaidBase,
  placeCardUnderTarget,
  promoteDirectRaidBase,
} from './stackTopology';

import {
  canMoveRaidTopOnlyToSideline,
  findMandatoryRaidTopReturnReplacement,
  isMoveReplacementAbilityAvailable,
  prepareMoveReplacement,
  getLineOverflowOffer,
} from './replacements';

import {
  type FieldDisplacement,
  recordFieldDisplacement,
  updateCombatStateForFieldReplacement,
  fieldLineNeedsDisplacement,
  isFieldLineZone,
  openFieldOverflow,
  transferWithinField,
} from './placement';
import {
  buildMovementTriggerContext,
  cleanFieldDepartureState,
  runCommittedMovementLifecycle,
} from './lifecycle';

export { canMoveRaidTopOnlyToSideline };

const PUBLIC_ZONES = new Set(['frontLine', 'energyLine', 'sidelined', 'removal']);

/**
 * Moves a card from its current location to a new zone.
 * This is an atomic mutator that handles all state updates related to moving a card.
 */
function checkCombatRole(
  G: GameState,
  cardId: string,
): { isAttacker: boolean; isBlocker: boolean } {
  const attackerCard = getAttacker(G);
  const isAttacker = !!(attackerCard && attackerCard.gameCardId === cardId);

  const { blockerIndex, attackerId } = G.combatState;
  let isBlocker = false;
  if (attackerId !== null && attackerId !== undefined) {
    const defenderField = getOpponentField(G, attackerId);
    const blockerCard =
      blockerIndex !== null && blockerIndex !== undefined
        ? defenderField.frontLine[blockerIndex]
        : null;
    isBlocker = !!(blockerCard && blockerCard.gameCardId === cardId);
  }

  return { isAttacker, isBlocker };
}

function verifyMoveAndGetMetadata(
  G: GameState,
  cardId: string,
  toZone: string,
  source: { playerId: string; zone: string; container: CardInstance[] },
  sourceCardId?: string,
  ctx?: ResolverContext,
  causeOrReason?: ZoneChangeCause | 'battle' | 'ability' | 'cost',
) {
  const { isAttacker, isBlocker } = checkCombatRole(G, cardId);
  const cause = normalizeZoneChangeCause(causeOrReason, toZone, sourceCardId, ctx);
  return { isAttacker, isBlocker, cause };
}

function isMoveBlockedBeforeCommit(
  G: GameState,
  card: CardInstance | undefined,
  source: { playerId: string; zone: string },
  toZone: string,
  sourceCardId: string | undefined,
  ctx: ResolverContext | undefined,
  causeOrReason: ZoneChangeCause | 'battle' | 'ability' | 'cost' | undefined,
): boolean {
  if (!card) return false;
  const destination = resolveOtherLineDestination(toZone, source.zone);
  const cause = normalizeZoneChangeCause(causeOrReason, toZone, sourceCardId, ctx);
  return (
    !canMoveCardToZone(G, card, source, destination, cause) ||
    (destination === 'hand' &&
      findDoesNotLeaveReplacement(
        G,
        card,
        source,
        destination,
        cause,
        ctx,
        'cannotReturnToHand',
      ) !== undefined)
  );
}

type MoveCardOptions = {
  removeRaidBaseId?: string;
  privateGroupDestinationId?: string;
  replacementPayment?: boolean;
  originalPlayMode?: 'normal' | 'effect';
  entryRestForDuration?: number;
  deferTriggers?: MovementLifecycleInput['deferTriggers'];
};

function snapshotCardsUnder(cardsUnder: CardsUnder[]): CardsUnder[] {
  return cardsUnder.map((card) => ({
    ...card,
    cardsUnder: snapshotCardsUnder(card.cardsUnder ?? []),
  }));
}

function findPreviousRaidBase(cards: CardsUnder[], baseId: string): CardsUnder | undefined {
  for (const card of cards) {
    if (card.gameCardId === baseId) return card;
    const nested = findPreviousRaidBase(card.cardsUnder ?? [], baseId);
    if (nested) return nested;
  }
  return undefined;
}

function collectPrivateUnderCardIds(cards: CardsUnder[]): string[] {
  return cards.flatMap((card) => {
    const ownIds =
      (card.visibility === 'private' || card.visibility === 'hidden') && card.gameCardId
        ? [card.gameCardId]
        : [];
    return [...ownIds, ...collectPrivateUnderCardIds(card.cardsUnder ?? [])];
  });
}

function captureMovementPreviousState(card: CardInstance): MovementPreviousState {
  const cardsUnder = snapshotCardsUnder(card.cardsUnder ?? []);
  const raidBase = card.raidedCard ? findPreviousRaidBase(cardsUnder, card.raidedCard) : undefined;
  return {
    isRaided: !!card.isRaided || !!card.raidedCard,
    cardsUnder,
    ...(raidBase?.gameCardId
      ? {
          raidBaseCardId: raidBase.gameCardId,
          // Card abilities are validated JSON definitions. Serialize the snapshot
          // because Boardgame.io movement runs inside an Immer proxy draft.
          raidBaseAbilities: JSON.parse(
            JSON.stringify(getPrintedAbilities(raidBase)),
          ) as CardAbility[],
        }
      : {}),
    privateUnderCardIds: [...new Set(collectPrivateUnderCardIds(cardsUnder))],
  };
}

type MovementInput = {
  cardId: string;
  destinationZone: string;
  sourceCardId?: string;
  context?: ResolverContext;
  cause?: ZoneChangeCause | 'battle' | 'ability' | 'cost';
  moveLocation?: 'top' | 'bottom';
  faceUpTopCard: boolean;
  visibility?: CardVisibility;
  options?: MoveCardOptions;
  expectedSource?: CardLocation;
};

type SourceContainer = NonNullable<ReturnType<typeof findCardContainer>>;

function cardLocation(source: SourceContainer, cardId: string): CardLocation {
  return {
    playerId: source.playerId,
    zone: source.zone,
    parentCardId: source.parentCardId,
    index: source.container.findIndex((card) => card?.gameCardId === cardId),
  };
}

function matchesExpectedSource(actual: CardLocation, expected?: CardLocation): boolean {
  return (
    !expected ||
    (actual.playerId === expected.playerId &&
      actual.zone === expected.zone &&
      actual.parentCardId === expected.parentCardId &&
      actual.index === expected.index)
  );
}

function buildMovedResult(
  from: CardLocation,
  requestedZone: string,
  event: MovedToZoneEvent,
): MovementResult {
  return { kind: 'moved', movement: { from, requestedZone, actualZone: event.to, event } };
}

function isHandLimitRemoval(G: GameState, source: SourceContainer, input: MovementInput): boolean {
  const action = G.postResolutionAction;
  return (
    source.zone === 'hand' &&
    input.destinationZone === 'removal' &&
    action?.type === 'endTurn' &&
    action.handLimitPending === true &&
    action.playerId === source.playerId &&
    input.sourceCardId === handLimitSourceId(source.playerId)
  );
}

/** A placement plan is private to one synchronous attempt and never survives a wait. */
function planOrdinaryPlacement(G: GameState, source: SourceContainer, input: MovementInput) {
  const { cardId, destinationZone, sourceCardId, context } = input;
  const { isAttacker, isBlocker, cause } = verifyMoveAndGetMetadata(
    G,
    cardId,
    destinationZone,
    source,
    sourceCardId,
    context,
    input.cause,
  );
  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  if (!card) return { kind: 'missingCard' as const };
  if (card.limitOverflowDestination && isHandLimitRemoval(G, source, input)) {
    return {
      kind: 'ready' as const,
      zone: card.limitOverflowDestination,
      cause: { category: 'rule' as const, sourceCardId },
      targetField: getPlayerField(G, source.playerId),
      isAttacker,
      isBlocker,
    };
  }
  const finalToZone = resolveFinalToZone(G, source, cardId, destinationZone, cause);

  const originalDestination = resolveOtherLineDestination(destinationZone, source.zone);
  const zone = canMoveCardToZone(G, card, source, finalToZone, cause)
    ? finalToZone
    : canMoveCardToZone(G, card, source, originalDestination, cause)
      ? originalDestination
      : undefined;
  if (!zone) return { kind: 'blocked' as const };

  const targetField = getPlayerField(G, source.playerId);
  if (
    isFieldLineZone(zone) &&
    fieldLineNeedsDisplacement(
      G,
      targetField,
      zone,
      source.playerId,
      cardId,
      'movement',
      input.options?.entryRestForDuration,
    )
  ) {
    return { kind: 'overflow' as const, zone, cause };
  }
  return { kind: 'ready' as const, zone, cause, targetField, isAttacker, isBlocker };
}

function getCardPreMoveMetrics(
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId?: string,
): { currentBpBeforeMove: number; currentRequiredEnergyBeforeMove: number } {
  return {
    currentBpBeforeMove: getPower(card, G, playerId, turnPlayerId),
    currentRequiredEnergyBeforeMove: getEffectiveRequiredEnergy(G, card, playerId, turnPlayerId),
  };
}

function captureFieldMetricsBeforeMove(
  G: GameState,
  source: { playerId: string; zone: string; container: CardInstance[] },
  cardId: string,
  ctx?: ResolverContext,
): { currentBpBeforeMove?: number; currentRequiredEnergyBeforeMove?: number } {
  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  if (!card || !isFieldLineZone(source.zone)) return {};
  const turnPlayerId = getTurnPlayerId(G, ctx?.triggerContext);
  return getCardPreMoveMetrics(G, card, source.playerId, turnPlayerId);
}

function getFormerUnderCardHost(
  G: GameState,
  destination: string,
  parentCardId?: string,
): FormerUnderCardHost | undefined {
  if (!parentCardId) return undefined;
  const host = findCardContainer(G, parentCardId);
  const card = host?.container.find((candidate) => candidate?.gameCardId === parentCardId);
  if (!host || !card) return;
  if (host.zone === 'sidelined' && destination === 'sidelined') {
    const deferredHost = deferredSidelineHost(G, parentCardId);
    if (deferredHost) return deferredHost;
  }
  return captureFormerUnderCardHost(G, card, host.playerId, host.zone);
  return undefined;
}

function extractAndCompleteCardMove(
  G: GameState,
  source: { playerId: string; zone: string; container: CardInstance[]; parentCardId?: string },
  cardId: string,
  finalToZone: string,
  targetField: Field,
  sourceCardId: string | undefined,
  ctx: ResolverContext | undefined,
  cause: ZoneChangeCause | undefined,
  moveLocation: 'top' | 'bottom',
  faceUpTopCard: boolean,
  isAttacker: boolean,
  isBlocker: boolean,
  visibility?: CardVisibility,
  moveOptions?: MoveCardOptions,
) {
  const { currentBpBeforeMove, currentRequiredEnergyBeforeMove } = captureFieldMetricsBeforeMove(
    G,
    source,
    cardId,
    ctx,
  );
  const sidelinedCardSnapshot =
    finalToZone === 'sidelined' ? captureSidelinedIdentity(G, cardId, source.playerId) : undefined;
  const sidelineEntryAbilityIds =
    finalToZone === 'sidelined'
      ? getSidelineEntryAbilityIds(G, findCardById(G, cardId) ?? undefined)
      : undefined;
  const host = getFormerUnderCardHost(G, finalToZone, source.parentCardId);
  const formerUnderCardHost = getMovingFieldHost(G, source, cardId);
  const extractedCard = extractCardAndRefreshSource(G, source, cardId);
  if (!extractedCard) return;
  return completeExtractedCardMove(G, extractedCard, source, host, finalToZone, targetField, {
    sourceCardId,
    ctx,
    zoneChangeCause: cause,
    moveLocation,
    faceUpTopCard,
    isAttacker,
    isBlocker,
    visibility,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
    ...moveOptions,
    formerUnderCardHost,
    sidelinedCardSnapshot,
    sidelineEntryAbilityIds,
  });
}

function getMovingFieldHost(
  G: GameState,
  source: { playerId: string; zone: string; container: CardInstance[] },
  cardId: string,
): FormerUnderCardHost | undefined {
  if (!isFieldLineZone(source.zone)) return undefined;
  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  if (card?.cardsUnder?.length) {
    return captureFormerUnderCardHost(G, card, source.playerId, source.zone);
  }
  return undefined;
}

function completeExtractedCardMove(
  G: GameState,
  extractedCard: CardInstance,
  source: { playerId: string; zone: string; container: CardInstance[]; parentCardId?: string },
  host: FormerUnderCardHost | undefined,
  finalToZone: string,
  targetField: Field,
  options: Omit<CardMoveCompletionOptions, 'previousState' | 'privateGroupChildren'>,
): MovedToZoneEvent {
  const previousState = captureMovementPreviousState(extractedCard);
  previousState.sidelinedCardSnapshot = options.sidelinedCardSnapshot;
  const privateGroupChildren = options.privateGroupDestinationId
    ? extractPrivateGroupChildren(G, extractedCard, targetField)
    : undefined;
  if (source.zone === 'under' && host) {
    previousState.underCardMovement = captureUnderCardDeparture(
      G,
      targetField,
      extractedCard,
      host,
      finalToZone,
    );
  }
  return completeCardMove(G, extractedCard, source, finalToZone, targetField, {
    ...options,
    previousState,
    privateGroupChildren,
  });
}

function applyOrdinaryPlacement(
  G: GameState,
  source: SourceContainer,
  input: MovementInput,
  plan: Extract<ReturnType<typeof planOrdinaryPlacement>, { kind: 'ready' }>,
  requestedZone: string,
): MovementResult {
  if (plan.zone === 'under') {
    const hostId = input.options?.privateGroupDestinationId ?? input.sourceCardId;
    if (!hostId || !canAttachCardUnder(G, input.cardId, hostId, source.parentCardId)) {
      return { kind: 'invalid', reason: 'invalidAttachment' };
    }
  }
  const from = cardLocation(source, input.cardId);
  const event = extractAndCompleteCardMove(
    G,
    source,
    input.cardId,
    plan.zone,
    plan.targetField,
    input.sourceCardId,
    input.context,
    plan.cause,
    input.moveLocation || 'top',
    input.faceUpTopCard,
    plan.isAttacker,
    plan.isBlocker,
    input.visibility,
    input.options,
  );
  return event
    ? buildMovedResult(from, requestedZone, event)
    : { kind: 'invalid', reason: 'missingCard' };
}

function attemptOrdinaryPlacement(
  G: GameState,
  input: MovementInput,
  requestedZone = input.destinationZone,
): MovementResult {
  const source = findCardContainer(G, input.cardId);
  if (!source) return { kind: 'invalid', reason: 'missingCard' };
  const card = source.container.find((candidate) => candidate?.gameCardId === input.cardId);
  if (
    isMoveBlockedBeforeCommit(
      G,
      card,
      source,
      input.destinationZone,
      input.sourceCardId,
      input.context,
      input.cause,
    )
  )
    return { kind: 'prevented' };

  const plan = planOrdinaryPlacement(G, source, input);
  switch (plan.kind) {
    case 'missingCard':
      return { kind: 'invalid', reason: 'missingCard' };
    case 'blocked':
      return { kind: 'prevented' };
    case 'overflow':
      return {
        kind: 'pending',
        resolution: openFieldOverflow(
          G,
          input.cardId,
          plan.zone,
          source,
          plan.cause,
          input.options?.originalPlayMode,
        ),
      };
    case 'ready':
      return applyOrdinaryPlacement(G, source, input, plan, requestedZone);
  }
}

function legacyWait(result: MovementResult): ResolutionResult | undefined {
  return result.kind === 'pending' ? result.resolution : undefined;
}

/** Payments require the exact destination, except a field substitute's own mandatory removal. */
export function commitReplacementPaymentMove(
  G: GameState,
  cardId: string,
  destinationZone: string,
  sourceCardId?: string,
  cause?: ZoneChangeCause,
  moveLocation?: 'top' | 'bottom',
  faceUpTopCard = false,
  allowSelfRemoval = false,
): MovementResult {
  if (destinationZone === 'none') return { kind: 'noOp' };
  const source = findCardContainer(G, cardId);
  if (!source) return { kind: 'invalid', reason: 'missingCard' };
  const input = { cardId, destinationZone, sourceCardId, cause, moveLocation, faceUpTopCard };
  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  if (isMoveBlockedBeforeCommit(G, card, source, destinationZone, sourceCardId, undefined, cause)) {
    return { kind: 'prevented' };
  }
  const plan = planOrdinaryPlacement(G, source, input);
  if (plan.kind !== 'ready') return { kind: 'prevented' };
  if (
    plan.zone !== destinationZone &&
    !(allowSelfRemoval && isSelfRemovalPayment(card, source.zone, destinationZone, plan))
  ) {
    return { kind: 'prevented' };
  }
  return applyOrdinaryPlacement(G, source, input, plan, destinationZone);
}

function isSelfRemovalPayment(
  card: CardInstance | undefined,
  from: string,
  requested: string,
  plan: Extract<ReturnType<typeof planOrdinaryPlacement>, { kind: 'ready' }>,
): boolean {
  if (!card || !isFieldLineZone(from) || requested !== 'sidelined' || plan.zone !== 'removal')
    return false;
  const rule = matchingSelfMovementRule(card, from, requested, plan.cause);
  return rule?.effectType === 'selfSidelineToRemoval' && rule.moveInsteadTo === plan.zone;
}

/** Compatibility entry for already chosen replacements. Capacity may still require a choice. */
export function commitMoveCard(
  G: GameState,
  cardId: string,
  toZone: string,
  sourceCardId?: string,
  ctx?: ResolverContext,
  causeOrReason?: MovementInput['cause'],
  moveLocation?: 'top' | 'bottom',
  faceUpTopCard = false,
  visibility?: CardVisibility,
  moveOptions?: MoveCardOptions,
): ResolutionResult | void {
  return legacyWait(
    attemptOrdinaryPlacement(G, {
      cardId,
      destinationZone: toZone,
      sourceCardId,
      context: ctx,
      cause: causeOrReason,
      moveLocation,
      faceUpTopCard,
      visibility,
      options: moveOptions,
    }),
  );
}

function promoteRaidBaseToField(
  G: GameState,
  source: { container: CardInstance[]; playerId: string },
  raidTopIndex: number,
): { raidTop: CardInstance; previousState: MovementPreviousState } | undefined {
  const raidTop = source.container[raidTopIndex];
  if (!raidTop?.cardsUnder) return undefined;
  const [base] = raidTop.cardsUnder;
  if (!base) return undefined;
  const previousState = captureMovementPreviousState(raidTop);
  promoteDirectRaidBase(G, source, raidTopIndex, raidTop, base, raidTop.cardsUnder);
  return { raidTop, previousState };
}

/**
 * Internal completion for raidTopSidelineInstead. It deliberately rebuilds
 * the promoted base before emitting the top card's normal leave events.
 */
export function moveRaidTopOnlyToSideline(
  G: GameState,
  raidTopCardId: string,
  expectedBaseCardId: string,
  sourceCardId: string | undefined,
  cause: ZoneChangeCause | undefined,
  placedInSideline = false,
): boolean {
  if (!canMoveRaidTopOnlyToSideline(G, raidTopCardId, expectedBaseCardId)) return false;

  const source = findCardContainer(G, raidTopCardId);
  if (!source || !isFieldLineZone(source.zone)) return false;
  const raidTopIndex = source.container.findIndex((card) => card?.gameCardId === raidTopCardId);
  const sidelinedCardSnapshot = captureSidelinedIdentity(G, raidTopCardId, source.playerId);
  const sidelineEntryAbilityIds = getSidelineEntryAbilityIds(G, source.container[raidTopIndex]);
  const promoted = promoteRaidBaseToField(G, source, raidTopIndex);
  if (!promoted) return false;

  const { raidTop, previousState } = promoted;
  previousState.sidelinedCardSnapshot = sidelinedCardSnapshot;
  const { isAttacker, isBlocker } = checkCombatRole(G, raidTopCardId);
  const turnPlayerId = getTurnPlayerId(G);
  const { currentBpBeforeMove, currentRequiredEnergyBeforeMove } = getCardPreMoveMetrics(
    G,
    raidTop,
    source.playerId,
    turnPlayerId,
  );
  completeCardMove(G, raidTop, source, 'sidelined', getPlayerField(G, source.playerId), {
    placedInSideline,
    sidelineEntryAbilityIds,
    sourceCardId,
    zoneChangeCause: cause,
    moveLocation: 'top',
    faceUpTopCard: false,
    isAttacker,
    isBlocker,
    previousState,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
  });
  return true;
}

/**
 * Resolves a mandatory Raid-top replacement atomically. The ordinary
 * full-stack split is retained, but the top's final destination is forced to
 * hand and only after ordinary top movement/cleanup is the post-return event
 * dispatched. This branch intentionally never enters PendingMoveReplacement.
 */
function findRaidTopReturnSource(
  G: GameState,
  raidTopCardId: string,
):
  | {
      source: NonNullable<ReturnType<typeof findCardContainer>>;
      raidTop: CardInstance;
      directBase: CardInstance;
    }
  | undefined {
  const source = findCardContainer(G, raidTopCardId);
  if (!source || !isFieldLineZone(source.zone)) return undefined;
  const raidTop = source.container.find((card) => card?.gameCardId === raidTopCardId);
  const directBase = raidTop?.cardsUnder?.[0];
  if (!raidTop?.isRaided || !raidTop.raidedCard || !directBase) return undefined;
  if (directBase.gameCardId !== raidTop.raidedCard) return undefined;
  return { source, raidTop, directBase };
}

function getRaidTopReturnMoveContext(
  G: GameState,
  raidTopCardId: string,
  ctx: ResolverContext | undefined,
):
  | {
      source: NonNullable<ReturnType<typeof findCardContainer>>;
      raidTop: CardInstance;
      directBase: CardInstance;
      previousState: MovementPreviousState;
      priorHiddenAttachedCards: CardsUnder[];
      isAttacker: boolean;
      isBlocker: boolean;
      currentBpBeforeMove: number;
      currentRequiredEnergyBeforeMove: number;
    }
  | undefined {
  const found = findRaidTopReturnSource(G, raidTopCardId);
  if (!found) return undefined;
  const { source, raidTop, directBase } = found;
  const previousState = captureMovementPreviousState(raidTop);
  const priorHiddenAttachedCards = snapshotCardsUnder(previousState.cardsUnder ?? []).filter(
    (card) => card.visibility === 'private' || card.visibility === 'hidden',
  );
  const { isAttacker, isBlocker } = checkCombatRole(G, raidTopCardId);
  const turnPlayerId = getTurnPlayerId(G, ctx?.triggerContext);
  const { currentBpBeforeMove, currentRequiredEnergyBeforeMove } = getCardPreMoveMetrics(
    G,
    raidTop,
    source.playerId,
    turnPlayerId,
  );
  return {
    source,
    raidTop,
    directBase,
    previousState,
    priorHiddenAttachedCards,
    isAttacker,
    isBlocker,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
  };
}

function triggerRaidTopReturnAbilities(
  G: GameState,
  move: NonNullable<ReturnType<typeof getRaidTopReturnMoveContext>>,
  returnedTop: CardInstance,
  ctx: ResolverContext | undefined,
  cause: ZoneChangeCause | undefined,
): void {
  const { source, directBase, previousState, priorHiddenAttachedCards } = move;
  if (priorHiddenAttachedCards.length < 3) return;
  const directBaseResultingZone = findCardContainer(G, directBase.gameCardId)?.zone;
  triggerAbilities(
    G,
    'onRaidedTopReturnedToHand',
    {
      playerId: source.playerId,
      turnPlayerId: getTurnPlayerId(G, ctx?.triggerContext),
      sourceCardId: returnedTop.gameCardId,
      returnedTopId: returnedTop.gameCardId,
      directBaseId: directBase.gameCardId,
      directBaseResultingZone,
      priorHiddenAttachedCards,
      priorHiddenAttachedCount: priorHiddenAttachedCards.length,
      wasRaidTopReturnReplacement: true,
      previousZone: source.zone,
      destinationZone: 'hand',
      previousPlayerId: source.playerId,
      zoneChangeCause: cause,
      triggeringCardPreviousState: previousState,
    },
    ctx,
    [returnedTop],
  );
}

function moveRaidTopToHandWithReplacement(
  G: GameState,
  raidTopCardId: string,
  sourceCardId: string | undefined,
  ctx: ResolverContext | undefined,
  cause: ZoneChangeCause | undefined,
): MovedToZoneEvent | undefined {
  const move = getRaidTopReturnMoveContext(G, raidTopCardId, ctx);
  if (!move) return undefined;
  const {
    source,
    previousState,
    isAttacker,
    isBlocker,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
  } = move;
  const formerUnderCardHost = getMovingFieldHost(G, source, raidTopCardId);
  const extractedTop = extractCardAndRefreshSource(G, source, raidTopCardId);
  if (!extractedTop) return undefined;

  const targetField = getPlayerField(G, source.playerId);
  // The ordinary splitter recursively flattens all nested cards into sideline
  // and clears their temporary effects before the returned top is placed.
  placeCardInTarget(G, extractedTop, 'hand', targetField, {
    sourceCardId,
    moveLocation: 'top',
    faceUpTopCard: false,
    formerUnderCardHost,
  });
  updateCombatStateForMove(G, 'hand', targetField, isAttacker, isBlocker);
  const event = recordMovedToZoneEvent(
    G,
    extractedTop.gameCardId,
    source.zone,
    'hand',
    source.playerId,
    cause,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
  );
  recordReturnedCardDeparture(G, extractedTop, source, event, { ctx, previousState });
  runCommittedMovementLifecycle(G, extractedTop, targetField, {
    event,
    sourceCardId,
    ctx,
    previousState,
  });
  triggerRaidTopReturnAbilities(G, move, extractedTop, ctx, cause);
  cleanFieldDepartureState(G, event.cardId, source.playerId);
  return event;
}

function applyDoesNotLeaveReplacement(
  G: GameState,
  card: CardInstance | undefined,
  source: { playerId: string; zone: string },
  toZone: string,
  cause: ZoneChangeCause | undefined,
  ctx?: ResolverContext,
): boolean {
  if (!card || isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G)) return false;
  const replacement = findDoesNotLeaveReplacement(G, card, source, toZone, cause, ctx);
  if (!replacement) return false;
  markAbilityUsed(G, replacement.ability, source.playerId);
  if (replacement.effectType === 'sidelineAtAttackPhaseEndInstead') {
    scheduleAttackPhaseEndSideline(G, card.gameCardId, source.playerId);
  }
  return true;
}

function applyMandatoryRaidTopReturn(
  G: GameState,
  input: MovementInput,
  source: SourceContainer,
  from: CardLocation,
  cause: ZoneChangeCause | undefined,
): MovementResult | undefined {
  const { cardId, destinationZone, sourceCardId, context } = input;
  if (!findMandatoryRaidTopReturnReplacement(G, cardId, destinationZone, source, context)) return;
  const card = source.container[from.index];
  if (
    card &&
    findDoesNotLeaveReplacement(G, card, source, 'hand', cause, context, 'cannotReturnToHand')
  ) {
    return { kind: 'prevented' };
  }
  const event = moveRaidTopToHandWithReplacement(G, cardId, sourceCardId, context, cause);
  return event ? buildMovedResult(from, destinationZone, event) : { kind: 'noOp' };
}

function executeMovementInput(G: GameState, input: MovementInput): MovementResult {
  const { cardId, destinationZone, sourceCardId, context, expectedSource } = input;
  const source = findCardContainer(G, cardId);
  if (!source) return { kind: 'invalid', reason: 'missingCard' };
  const from = cardLocation(source, cardId);
  const card = source.container[from.index];
  if (!card) return { kind: 'invalid', reason: 'missingCard' };
  if (!matchesExpectedSource(from, expectedSource)) {
    return { kind: 'invalid', reason: 'staleSource' };
  }
  if (
    isMoveBlockedBeforeCommit(G, card, source, destinationZone, sourceCardId, context, input.cause)
  ) {
    return { kind: 'prevented' };
  }

  const cause = normalizeZoneChangeCause(input.cause, destinationZone, sourceCardId, context);
  const requested = resolveOtherLineDestination(destinationZone, source.zone);
  const redirectedZone = getRedirectedMoveZone(G, card, source, requested, cause);
  if (redirectedZone) {
    return attemptOrdinaryPlacement(
      G,
      {
        cardId,
        destinationZone: redirectedZone,
        sourceCardId,
        context,
        cause,
        faceUpTopCard: false,
      },
      destinationZone,
    );
  }
  if (applyDoesNotLeaveReplacement(G, card, source, destinationZone, cause, context)) {
    return { kind: 'prevented' };
  }
  return (
    applyMandatoryRaidTopReturn(G, input, source, from, cause) ??
    resolvePreparedMove(G, source, { ...input, cause }, cause)
  );
}

/** Typed requests are resolved against the current state on every attempt, including retries. */
export function executeMovement(G: GameState, request: MovementRequest): MovementResult {
  const { destination } = request;
  if (destination.zone === 'none') return { kind: 'noOp' };
  return executeMovementInput(G, {
    cardId: request.cardId,
    expectedSource: request.expectedSource,
    destinationZone: destination.zone,
    sourceCardId: request.sourceCardId,
    context: request.context,
    cause: request.cause,
    moveLocation: destination.zone === 'deck' ? destination.position : undefined,
    faceUpTopCard: destination.zone === 'deck' && destination.faceUpTop === true,
    visibility: 'visibility' in destination ? destination.visibility : undefined,
  });
}

export function executeBattleDefeat(G: GameState, request: BattleDefeatRequest): MovementResult {
  return executeMovementInput(G, {
    cardId: request.cardId,
    destinationZone: request.destination,
    moveLocation: request.destination === 'deck' ? 'bottom' : undefined,
    sourceCardId: request.replacementSourceId,
    context: request.context,
    cause: 'battle',
    faceUpTopCard: false,
  });
}

/** Revalidate the live source and host topology before extracting a card. */
export function executeAttachment(G: GameState, request: AttachmentRequest): MovementResult {
  const source = findCardContainer(G, request.cardId);
  if (!source) return { kind: 'invalid', reason: 'missingCard' };
  if (!canAttachCardUnder(G, request.cardId, request.hostId, source.parentCardId)) {
    return { kind: 'invalid', reason: 'invalidAttachment' };
  }
  return executeMovementInput(G, {
    cardId: request.cardId,
    destinationZone: 'under',
    sourceCardId: request.hostId,
    context: request.context,
    cause: request.cause,
    moveLocation: request.position,
    faceUpTopCard: request.faceUpTop === true,
    visibility: request.visibility,
  });
}

/** Move a direct Raid base without clearing its link before extraction. */
export function executeRaidBaseDetachment(
  G: GameState,
  request: RaidBaseDetachmentRequest,
): MovementResult {
  const { cardId, hostId, destinationZone, sourceCardId, context, moveLocation, visibility } =
    request;
  const source = findCardContainer(G, cardId);
  const host = getAttachmentHost(G, hostId);
  if (source?.parentCardId !== hostId || host?.raidedCard !== cardId || !host.isRaided) {
    return { kind: 'invalid', reason: 'staleSource' };
  }
  const cause = {
    category: 'ability',
    sourceCardId,
    sourcePlayerId: context?.resolvingPlayerId,
  } as const;
  if (destinationZone === 'none') return { kind: 'noOp' };
  if (destinationZone === 'under') {
    return executeAttachment(G, { cardId, hostId: sourceCardId, visibility, cause, context });
  }
  return executeMovementInput(G, {
    cardId,
    destinationZone,
    sourceCardId,
    context,
    cause,
    moveLocation,
    faceUpTopCard: false,
    visibility,
  });
}

/** A hand cost is one placement batch even though its movement records are per card. */
export function moveCardsForHandCost(
  G: GameState,
  field: Field,
  cardIds: readonly string[],
  cause: ZoneChangeCause,
): ResolutionResult | undefined {
  const triggers: (() => void)[] = [];
  try {
    for (const cardId of cardIds) {
      if (!field.hand.some((card) => card.gameCardId === cardId)) continue;
      const result = executeMovementInput(G, {
        cardId,
        destinationZone: 'sidelined',
        sourceCardId: cause.sourceCardId,
        cause,
        faceUpTopCard: false,
        options: { deferTriggers: (trigger) => triggers.push(trigger) },
      });
      if (result.kind === 'pending') return result.resolution;
    }
  } finally {
    for (const trigger of triggers) trigger();
  }
}

/** Positional adapter for resolver callers that still consume only waits. */
export function moveCard(
  G: GameState,
  cardId: string,
  toZone: string,
  sourceCardId?: string,
  ctx?: ResolverContext,
  causeOrReason?: MovementInput['cause'],
  moveLocation?: 'top' | 'bottom',
  faceUpTopCard = false,
  visibility?: CardVisibility,
  moveOptions?: MoveCardOptions,
): ResolutionResult | void {
  return legacyWait(
    executeMovementInput(G, {
      cardId,
      destinationZone: toZone,
      sourceCardId,
      context: ctx,
      cause: causeOrReason,
      moveLocation,
      faceUpTopCard,
      visibility,
      options: moveOptions,
    }),
  );
}

function getRedirectedMoveZone(
  G: GameState,
  card: CardInstance | undefined,
  source: { playerId: string; zone: string },
  requestedDestination: string,
  cause: ZoneChangeCause | undefined,
): string | undefined {
  if (!card) return undefined;
  return getDepartureReplacement(
    G,
    card,
    source.playerId,
    source.zone,
    requestedDestination,
    cause,
  );
}

function prepareMoveCardReplacement(
  G: GameState,
  cardId: string,
  toZone: string,
  source: ReturnType<typeof findCardContainer>,
  sourceCardId: string | undefined,
  cause: ZoneChangeCause | undefined,
  ctx: ResolverContext | undefined,
  moveLocation: 'top' | 'bottom' | undefined,
  faceUpTopCard: boolean,
  moveOptions: MoveCardOptions | undefined,
): ResolutionResult | undefined {
  if (!source) return undefined;
  return prepareMoveReplacement(
    G,
    cardId,
    toZone,
    source,
    sourceCardId,
    cause,
    ctx,
    moveLocation,
    faceUpTopCard,
    moveOptions,
  );
}

function extractCardFromSource(
  source: { container: CardInstance[] },
  cardId: string,
): CardInstance | null {
  const cardIndex = source.container.findIndex((c) => c?.gameCardId === cardId);
  if (cardIndex === -1) return null;
  const [card] = cardStorage.remove(source.container, cardIndex, 1);
  return card || null;
}

function extractCardAndRefreshSource(
  G: GameState,
  source: { container: CardInstance[]; zone: string; parentCardId?: string },
  cardId: string,
): CardInstance | null {
  const window = findOwningDeckWindow(G, source);
  if (source.zone === 'deckWindow' && !window) return null;

  const parent = source.parentCardId ? findCardById(G, source.parentCardId) : undefined;
  const extractedCard = extractCardFromSource(source, cardId);
  if (!extractedCard) return null;

  // Overflow is checked before extraction. Keep the Raid link until the base
  // actually leaves its host, including when a pending replacement is accepted.
  if (parent?.raidedCard === cardId) {
    clearRaidBaseLink(parent);
  }
  if (window) {
    window.remainingCardIds = window.remainingCardIds.filter((id) => id !== cardId);
  }
  if (source.zone === 'deck') {
    refreshTopDeckVisibility(source.container);
  }
  return extractedCard;
}

function findOwningDeckWindow(G: GameState, source: { zone: string; container: CardInstance[] }) {
  if (source.zone !== 'deckWindow') return undefined;
  return Object.values(G.activeResolution?.deckWindows ?? {}).find(
    (entry) => entry.cards === source.container,
  );
}

const PLAY_SOURCES_WITH_MOVEMENT_EVENTS = new Set([
  'sidelined',
  'resolution',
  'revealed',
  'under',
  'deckWindow',
]);

export function placeUnitForPlay(G: GameState, request: PlayPlacementRequest): PlayPlacementResult {
  const { cardId, playerId, destination } = request;
  const source = findCardContainer(G, cardId);
  if (!source || source.playerId !== playerId) return { kind: 'unavailable' };

  const field = getPlayerField(G, playerId);
  const movement = moveUnitIntoPlay(G, field, source.zone, request);
  if (movement?.kind === 'pending') return movement;

  const current = findCardContainer(G, cardId);
  if (current?.zone !== destination || current.playerId !== playerId)
    return { kind: 'unavailable' };
  const card = findCardById(G, cardId);
  if (!card) return { kind: 'unavailable' };
  removePlayedRevealAlias(G, cardId);
  return { kind: 'readyToFinalize', card, sourceZone: source.zone };
}

function moveUnitIntoPlay(
  G: GameState,
  field: Field,
  sourceZone: string,
  { cardId, playerId, destination, playMode, cause, entryRestForDuration }: PlayPlacementRequest,
): MovementResult | undefined {
  if (
    cause ||
    PLAY_SOURCES_WITH_MOVEMENT_EVENTS.has(sourceZone) ||
    fieldLineNeedsDisplacement(
      G,
      field,
      destination,
      playerId,
      cardId,
      'play',
      entryRestForDuration,
    )
  ) {
    return executeMovementInput(G, {
      cardId,
      destinationZone: destination,
      sourceCardId: cause?.sourceCardId,
      cause,
      faceUpTopCard: false,
      options: { originalPlayMode: playMode, entryRestForDuration },
    });
  }

  transferWithinField(field, cardId, sourceZone as FieldZone, destination);
}

/** Stage a played event without ordinary zone-entry or departure dispatch. */
export function stagePlayedEvent(G: GameState, request: PlayStagingRequest): PlayStagingResult {
  const { cardId, playerId, cause } = request;
  const staged = G.resolution.find((card) => card.gameCardId === cardId);
  if (staged) {
    removePlayedRevealAlias(G, cardId);
    return { kind: 'staged', card: staged, sourceZone: 'resolution' };
  }

  const source = findCardContainer(G, cardId);
  if (!source || source.playerId !== playerId) return { kind: 'unavailable' };
  const card = extractCardAndRefreshSource(G, source, cardId);
  if (!card) return { kind: 'unavailable' };

  const publicCard = setCardVisibilityPublic(card);
  cardStorage.insert(G.resolution, [publicCard]);
  recordCompletedCardMove(G, publicCard, source, 'resolution', cause);
  removePlayedRevealAlias(G, cardId);
  return { kind: 'staged', card: publicCard, sourceZone: source.zone };
}

function removePlayedRevealAlias(G: GameState, cardId: string): void {
  const revealed = G.activeResolution?.revealedCards;
  if (!revealed) return;
  const index = revealed.findIndex((card) => card.gameCardId === cardId);
  if (index !== -1) cardStorage.remove(revealed, index, 1);
}

export function transferAfterResolution(
  G: GameState,
  request: ResolutionTransferRequest,
): MovementResult {
  return executeMovementInput(G, { ...request, faceUpTopCard: false });
}

/** The trigger caller establishes the source owner before looking up the shared resolution card. */
export function settleFailedLifeRaid(G: GameState, field: Field, card: CardInstance): void {
  if (findCardContainer(G, card.gameCardId)) {
    transferAfterResolution(G, { cardId: card.gameCardId, destinationZone: 'hand' });
    return;
  }
  cardStorage.insert(field.hand, [card]);
}

function resolveFinalToZone(
  G: GameState,
  source: { playerId: string; zone: string; container: CardInstance[] },
  cardId: string,
  toZone: string,
  cause?: ZoneChangeCause,
): string {
  const card = source.container.find((c) => c?.gameCardId === cardId);
  const replacement = resolveSelfMovementReplacementZone(
    G,
    card,
    source.zone,
    toZone,
    source.playerId,
    cause,
  );
  return resolveOtherLineDestination(
    applyGlobalSidelineToEnergyReplacement(G, replacement ?? toZone, source.playerId),
    source.zone,
  );
}

function applyGlobalSidelineToEnergyReplacement(
  G: GameState,
  finalToZone: string,
  movingPlayerId: string,
): string {
  if (finalToZone !== 'sidelined') return finalToZone;

  const replacement = G.fieldEffects.find((e) => {
    if (e.type !== 'replacementEffect' || e.effectType !== 'sidelinedToEnergyLine') return false;
    const sourceCard = findCardById(G, e.sourceCardId);
    return sourceCard && !isCardAbilitiesSuppressed(sourceCard, G);
  });

  return replacement && replacement.playerId !== movingPlayerId ? 'energyLine' : finalToZone;
}

function resolveOtherLineDestination(finalToZone: string, sourceZone: string): string {
  if (finalToZone !== 'otherLine') return finalToZone;
  if (sourceZone === 'frontLine') return 'energyLine';
  if (sourceZone === 'energyLine') return 'frontLine';
  return 'sidelined';
}

function movementReplacementRuleMatches(
  rule: NonNullable<CardInstance['movementReplacementRules']>[number],
  sourceZone: string,
  toZone: string,
): boolean {
  if (rule.effectType !== 'selfSidelineToRemoval' && rule.effectType !== 'selfRemovalToSideline') {
    return false;
  }
  if (rule.appliesTo !== 'self') return false;
  if (rule.wouldMoveTo !== toZone) return false;
  return (
    !rule.fromZones ||
    rule.fromZones.includes('any') ||
    (rule.fromZones as readonly string[]).includes(sourceZone)
  );
}

function matchesBpZeroReplacement(action: EffectAction, causeKind?: string): boolean {
  if (action.type !== 'replacementEffect' || !action.destinationZone) return false;
  if (action.effectType !== 'zeroBpToRemoval') return false;
  const departureCauses = (action as { departureCauses?: string[] }).departureCauses;
  return (
    departureCauses?.includes('bpReductionToZero') === true && causeKind === 'bpReductionToZero'
  );
}

function canUseBpZeroReplacementAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
): boolean {
  return (
    !isPassiveAbilitySuppressed(G, card, ability) &&
    isMoveReplacementAbilityAvailable(G, ability, playerId) &&
    conditionsMet(G, ability, card.gameCardId, playerId)
  );
}

function getBpZeroReplacementDestination(
  G: GameState,
  ability: CardAbility,
  cardId: string,
  playerId: string,
  causeKind?: string,
): string | undefined {
  const action = ability.actions?.find((a) => matchesBpZeroReplacement(a, causeKind));
  if (action && 'destinationZone' in action && action.destinationZone) {
    if (conditionsMet(G, action, cardId, playerId)) {
      return action.destinationZone;
    }
  }
  return undefined;
}

function resolveAbilityMovementReplacementZone(
  G: GameState,
  card: CardInstance,
  playerId: string,
  cause?: ZoneChangeCause,
): string | undefined {
  if (isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G)) return undefined;

  const abilities = getAllAbilities(card, G);
  for (const ability of abilities) {
    if (!canUseBpZeroReplacementAbility(G, card, ability, playerId)) continue;

    const destination = getBpZeroReplacementDestination(
      G,
      ability,
      card.gameCardId,
      playerId,
      cause?.kind,
    );
    if (destination) return destination;
  }
  return undefined;
}

function resolveSelfMovementReplacementZone(
  G: GameState,
  card: CardInstance | undefined,
  sourceZone: string,
  toZone: string,
  playerId: string,
  cause?: ZoneChangeCause,
): string | undefined {
  if (!card || isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G))
    return undefined;

  return (
    matchingSelfMovementRule(card, sourceZone, toZone, cause)?.moveInsteadTo ??
    resolveAbilityMovementReplacementZone(G, card, playerId, cause)
  );
}

function matchingSelfMovementRule(
  card: CardInstance,
  sourceZone: string,
  toZone: string,
  cause?: ZoneChangeCause,
) {
  return card.movementReplacementRules?.find(
    (rule) =>
      movementReplacementRuleMatches(rule, sourceZone, toZone) &&
      !isMovementReplacementExcluded(rule, sourceZone, cause),
  );
}

function isMovementReplacementExcluded(
  rule: NonNullable<CardInstance['movementReplacementRules']>[number],
  sourceZone: string,
  cause?: ZoneChangeCause,
): boolean {
  return (rule.exclude ?? []).some((exclusion) => {
    if (exclusion.sourceZone && exclusion.sourceZone !== sourceZone) return false;
    if (exclusion.playMode && exclusion.playMode !== resolveMovementPlayMode(cause)) return false;
    if (exclusion.cause && !zoneChangeCauseMatches(cause, exclusion.cause)) return false;
    return true;
  });
}

function resolveMovementPlayMode(cause?: ZoneChangeCause): 'normal' | 'effect' | undefined {
  if (cause?.category === 'rule' && cause.kind === 'normalPlayCleanup') {
    return 'normal';
  }
  return undefined;
}

function zoneChangeCauseMatches(
  cause: ZoneChangeCause | undefined,
  match: NonNullable<
    NonNullable<CardInstance['movementReplacementRules']>[number]['exclude']
  >[number]['cause'],
): boolean {
  if (!cause || !match) return false;
  if ('anyOf' in match) {
    return match.anyOf.some((entry) => zoneChangeCauseMatches(cause, entry));
  }
  if (match.category && match.category !== cause.category) return false;
  if (match.kind && match.kind !== cause.kind) return false;
  return true;
}

function placeCardInTarget(
  G: GameState,
  card: CardInstance,
  toZone: string,
  targetField: Field,
  options: CardMoveCompletionOptions,
) {
  const {
    sourceCardId,
    moveLocation,
    faceUpTopCard,
    visibility,
    zoneChangeCause,
    privateGroupDestinationId,
    privateGroupChildren,
    formerUnderCardHost,
  } = options;
  if (toZone === 'under') {
    placeCardUnderTarget(
      G,
      card,
      privateGroupDestinationId ?? sourceCardId,
      visibility,
      privateGroupChildren,
    );
    return;
  }

  if (toZone === 'removal' && options.removeRaidBaseId)
    removeDepartingRaidBase(G, card, targetField, options.removeRaidBaseId);
  handleStackSplitting(G, card, toZone, targetField, zoneChangeCause, formerUnderCardHost);
  clearStaleRaidBaseOnFieldEntry(card, toZone);

  const targetContainer = targetField[toZone as FieldZone];
  if (Array.isArray(targetContainer)) {
    if (toZone === 'deck') {
      placeCardsInDeck(targetContainer, [card], moveLocation, faceUpTopCard);
      return;
    }

    cardStorage.insert(targetContainer, [
      applyZoneVisibility(card, toZone, faceUpTopCard, visibility),
    ]);
  }
}

function applyZoneVisibility(
  card: CardInstance,
  toZone: string,
  faceUpTopCard: boolean,
  visibility?: CardVisibility,
): CardInstance {
  if (PUBLIC_ZONES.has(toZone)) {
    return setCardVisibilityPublic(card);
  }

  if (visibility) {
    return { ...card, visibility };
  }
  if (toZone === 'life' && faceUpTopCard) {
    return { ...card, visibility: 'public' };
  }
  if (toZone === 'hand' || toZone === 'life') {
    return setCardVisibilityForZone(card, toZone);
  }
  return card;
}

function updateCombatStateForMove(
  G: GameState,
  finalToZone: string,
  targetField: Field,
  isAttacker: boolean,
  isBlocker: boolean,
  destinationIndex?: number,
) {
  if (isAttacker) {
    if (finalToZone === 'frontLine' || finalToZone === 'energyLine') {
      const targetContainer = targetField[finalToZone as keyof Field];
      if (Array.isArray(targetContainer)) {
        G.combatState.attackerZone = finalToZone;
        G.combatState.attackerIndex = destinationIndex ?? targetContainer.length - 1;
      }
    } else {
      G.combatState.attackerZone = undefined;
      G.combatState.attackerIndex = null;
    }
  }

  if (isBlocker) {
    if (finalToZone !== 'frontLine') {
      G.combatState.blockerIndex = null;
    } else {
      const targetContainer = targetField.frontLine;
      G.combatState.blockerIndex = destinationIndex ?? targetContainer.length - 1;
    }
  }
}

type SwapPosition = NonNullable<ReturnType<typeof getSwapPosition>>;

function getFieldSwapPair(G: GameState, firstId: string, secondId: string) {
  const first = getSwapPosition(G, firstId);
  const second = getSwapPosition(G, secondId);
  if (
    !first ||
    !second ||
    firstId === secondId ||
    first.playerId !== second.playerId ||
    !isFieldLineZone(first.zone) ||
    !isFieldLineZone(second.zone)
  )
    return undefined;
  return [first, second] as const;
}

function canSwapBetweenLinesByRule(G: GameState, first: SwapPosition, second: SwapPosition) {
  const cause = { category: 'rule' } as const;
  return (
    first.zone !== second.zone &&
    canMoveCardToZone(G, first.card, first, second.zone, cause) &&
    canMoveCardToZone(G, second.card, second, first.zone, cause)
  );
}

function resolveSwapPair(G: GameState, request: SwapRequest) {
  const [firstId, secondId] = request.cardIds;
  const { cause, lineMove } = request;
  const pair = getFieldSwapPair(G, firstId, secondId);
  if (!pair) return undefined;
  if (cause.category === 'rule') {
    return canSwapBetweenLinesByRule(G, ...pair) ? pair : undefined;
  }
  if (!lineMove) {
    return getLegalSwapPair(
      G,
      firstId,
      secondId,
      cause.sourcePlayerId ?? pair[0].playerId,
      cause.sourceCardId ?? '',
      cause,
    );
  }
  const option = getLineMoveOption(
    G,
    lineMove.action,
    lineMove.playerId,
    firstId,
    cause.sourceCardId,
    undefined,
    undefined,
    cause,
  );
  return option?.swapPartnerIds.includes(secondId) ? pair : undefined;
}

/** Commit both slots before recording movement or evaluating either trigger. */
export function executeSwap(G: GameState, request: SwapRequest): SwapResult {
  const {
    cardIds: [firstId, secondId],
    cause,
    context,
    bufferTriggers = false,
  } = request;
  const pair = resolveSwapPair(G, request);
  if (!pair) return { kind: 'invalid' };
  const [first, second] = pair;

  const changesLines = crossesFieldLines(first.zone, second.zone);
  const moves = changesLines
    ? [
        prepareSwappedLineMove(G, first, second, context),
        prepareSwappedLineMove(G, second, first, context),
      ]
    : [];
  const firstLocation = swapLocation(first);
  const secondLocation = swapLocation(second);

  cardStorage.replaceAt(first.container, first.index, second.card);
  cardStorage.replaceAt(second.container, second.index, first.card);

  const completion = changesLines
    ? completeSwappedLineMoves(G, moves, cause, context, bufferTriggers)
    : undefined;
  return {
    kind: 'swapped',
    cards: [
      { cardId: firstId, from: firstLocation, to: secondLocation, event: completion?.events[0] },
      { cardId: secondId, from: secondLocation, to: firstLocation, event: completion?.events[1] },
    ],
    resolution: completion?.resolution,
  };
}

export function getLineMovementBatchSources(
  G: GameState,
  ids: readonly string[],
  playerId: string,
  cause: ZoneChangeCause,
) {
  if (new Set(ids).size !== ids.length) return;
  const positions: Array<SwapPosition & { zone: 'frontLine' | 'energyLine' }> = [];
  for (const id of ids) {
    const source = getSwapPosition(G, id);
    if (!source || source.playerId !== playerId || !isFieldLineZone(source.zone)) return;
    const zone = source.zone;
    const destination = zone === 'frontLine' ? 'energyLine' : 'frontLine';
    if (!canMoveCardToZone(G, source.card, source, destination, cause)) return;
    positions.push({ ...source, zone });
  }
  return positions;
}

function getBatchDisplacements(G: GameState, batch: PendingLineMovementBatch) {
  const { cardIds, playerId, removals } = batch;
  if (new Set(removals).size !== removals.length) return;
  const displacements: Array<{
    cardId: string;
    playerId: string;
    zone: 'frontLine' | 'energyLine';
  }> = [];
  for (const cardId of removals) {
    const source = getSwapPosition(G, cardId);
    if (
      !source ||
      source.playerId !== playerId ||
      !isFieldLineZone(source.zone) ||
      cardIds.includes(cardId)
    ) {
      return;
    }
    displacements.push({ cardId, playerId, zone: source.zone });
  }
  return displacements;
}

function prepareLineBatchCommit(
  G: GameState,
  batch: PendingLineMovementBatch,
  sources: SwapPosition[],
  context?: ResolverContext,
) {
  const { cardIds, playerId, removals } = batch;
  const field = getPlayerField(G, playerId);
  const ids = new Set([...cardIds, ...removals]);
  const fronts = field.frontLine.filter((card) => !ids.has(card.gameCardId));
  const energy = field.energyLine.filter((card) => !ids.has(card.gameCardId));
  const moves = sources.map((source) => {
    const zone = source.zone === 'frontLine' ? 'energyLine' : 'frontLine';
    const line = zone === 'frontLine' ? fronts : energy;
    const move = prepareSwappedLineMove(G, source, { zone, playerId, index: line.length }, context);
    line.push(source.card);
    return move;
  });
  if (
    energy.length > 4 ||
    fronts.length > getFrontLineLimitForProjectedLines(G, playerId, fronts, energy)
  )
    return;
  return { fronts, energy, moves };
}

/** Line overflow is a rules procedure, even when an ability supplied the incoming card. */
export function displaceFieldCard(
  G: GameState,
  displacement: FieldDisplacement,
  cause: ZoneChangeCause,
  acceptedRemoval?: boolean,
  beforeRemovalEvent?: () => void,
) {
  const { cardId, playerId, zone } = displacement;
  const field = getPlayerField(G, playerId);
  const container = field[zone];
  const index = container.findIndex((card) => card.gameCardId === cardId);
  if (index === -1) return undefined;
  const card = container[index];
  updateCombatStateForFieldReplacement(G, playerId, zone, index, card);
  if (
    !acceptedRemoval &&
    card.limitOverflowDestination &&
    !isCardAbilitiesSuppressed(card, G) &&
    !isCardBaseSuppressed(card, G)
  ) {
    extractAndCompleteCardMove(
      G,
      { playerId, zone, container },
      cardId,
      card.limitOverflowDestination,
      field,
      undefined,
      undefined,
      { category: 'rule' },
      'top',
      false,
      false,
      false,
    );
    return card.limitOverflowDestination;
  }
  const formerHost = getMovingFieldHost(G, { playerId, zone, container }, cardId);
  if (acceptedRemoval) {
    const baseId = getLineOverflowOffer(G, cardId)?.directRaidBaseCardId;
    if (baseId) removeDepartingRaidBase(G, card, field, baseId);
  }
  cardStorage.remove(container, index, 1);
  const removed = setCardVisibilityPublic(card);
  cardStorage.insert(field.removal, [removed]);
  beforeRemovalEvent?.();
  recordFieldDisplacement(G, displacement, cause);
  splitDisplacedStack(G, removed, field, cause, formerHost);
  return 'removal' as const;
}

function splitDisplacedStack(
  G: GameState,
  removed: CardInstance,
  field: Field,
  cause: ZoneChangeCause,
  formerHost?: FormerUnderCardHost,
): void {
  // A detached card replacing its own host must move directly from under it.
  // Keep it attached until extraction clears the Raid link. Split only its siblings.
  const incomingId = G.pendingPlayCard?.cardId;
  const incoming =
    incomingId && removed.cardsUnder?.find((child) => child.gameCardId === incomingId);
  if (incoming)
    cardStorage.replaceZone(
      removed,
      'cardsUnder',
      removed.cardsUnder?.filter((child) => child !== incoming),
    );
  handleStackSplitting(G, removed, 'removal', field, cause, formerHost);
  if (incoming) {
    cardStorage.replaceZone(removed, 'cardsUnder', [incoming]);
    if (removed.raidedCard === incoming.gameCardId) removed.isRaided = true;
  }
}

/** Commit the approved line changes before publishing any onLineMoved trigger. */
export function executeLineMovementBatch(
  G: GameState,
  batch: PendingLineMovementBatch,
  cause: ZoneChangeCause,
  context?: ResolverContext,
): number | ResolutionResult {
  const { cardIds, playerId } = batch;
  const sources = getLineMovementBatchSources(G, cardIds, playerId, cause);
  const displacements = getBatchDisplacements(G, batch);
  const projection = sources && prepareLineBatchCommit(G, batch, sources, context);
  if (!displacements || !projection) return { status: 'INVALID', playerId };
  const { fronts, energy, moves } = projection;
  const field = getPlayerField(G, playerId);
  if (cause.category === 'rule') {
    setTurnPhase(G, 'movement');
    (G.turnHistory.cardsMovedBetweenLines ??= []).push(...cardIds);
  }
  const acceptedRemovals = new Set(batch.acceptedRemovalIds);
  for (const displacement of displacements) {
    displaceFieldCard(G, displacement, cause, acceptedRemovals.has(displacement.cardId));
  }
  cardStorage.replaceZone(field, 'frontLine', fronts);
  cardStorage.replaceZone(field, 'energyLine', energy);
  const completion = completeSwappedLineMoves(G, moves, cause, context, true);
  return completion.resolution ?? completion.events.length;
}

function swapLocation({ zone, playerId, index, parentCardId }: SwapPosition): CardLocation {
  return { zone, playerId, index, parentCardId };
}

function crossesFieldLines(from: string, to: string): boolean {
  return from !== to && isFieldLineZone(from) && isFieldLineZone(to);
}

function prepareSwappedLineMove(
  G: GameState,
  source: SwapPosition,
  destination: Pick<SwapPosition, 'zone' | 'playerId' | 'index'>,
  ctx?: ResolverContext,
) {
  return {
    source,
    destination,
    metrics: getCardPreMoveMetrics(
      G,
      source.card,
      source.playerId,
      getTurnPlayerId(G, ctx?.triggerContext),
    ),
    roles: checkCombatRole(G, source.card.gameCardId),
    previousState: captureMovementPreviousState(source.card),
  };
}

function completeSwappedLineMoves(
  G: GameState,
  moves: ReturnType<typeof prepareSwappedLineMove>[],
  cause: ZoneChangeCause,
  ctx: ResolverContext | undefined,
  useBuffer: boolean,
): { events: MovedToZoneEvent[]; resolution: ResolutionResult | undefined } {
  const contexts = moves.map(({ source, destination, metrics, roles, previousState }) => {
    const event = recordMovedToZoneEvent(
      G,
      source.card.gameCardId,
      source.zone,
      destination.zone,
      source.playerId,
      cause,
      metrics.currentBpBeforeMove,
      metrics.currentRequiredEnergyBeforeMove,
    );
    updateCombatStateForMove(
      G,
      destination.zone,
      getPlayerField(G, destination.playerId),
      roles.isAttacker,
      roles.isBlocker,
      destination.index,
    );
    const context = buildMovementTriggerContext(
      G,
      source.card,
      source,
      destination.zone,
      cause.sourceCardId,
      ctx,
      cause,
      previousState,
    );
    context.turnPlayerId ??= G.turnPlayerId ?? cause.sourcePlayerId;
    return { context, event };
  });
  for (const owner of new Set(moves.map(({ source }) => source.playerId))) {
    updateEnergyAvailable(G, getPlayerField(G, owner), owner);
  }
  let result: ResolutionResult | undefined;
  for (const { context } of contexts) {
    const triggered = triggerAbilities(G, 'onLineMoved', context, ctx, [], useBuffer);
    if (typeof triggered === 'object') result ??= triggered;
  }
  return { resolution: result, events: contexts.map(({ event }) => event) };
}

function recordCompletedCardMove(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string; parentCardId?: string },
  finalToZone: string,
  zoneChangeCause: ZoneChangeCause | undefined,
  currentBpBeforeMove?: number,
  currentRequiredEnergyBeforeMove?: number,
  destinationHostId?: string,
): MovedToZoneEvent {
  const fromHost = source.parentCardId && getAttachmentHost(G, source.parentCardId);
  const toHost = destinationHostId && getAttachmentHost(G, destinationHostId);
  return recordMovedToZoneEvent(
    G,
    card.gameCardId,
    source.zone,
    finalToZone,
    source.playerId,
    zoneChangeCause,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
    {
      ...(fromHost ? { fromHost: captureCardLabel(fromHost) } : {}),
      ...(toHost ? { toHost: captureCardLabel(toHost) } : {}),
    },
  );
}

type CardMoveCompletionOptions = {
  removeRaidBaseId?: string;
  placedInSideline?: boolean;
  sidelineEntryAbilityIds?: string[];
  sidelinedCardSnapshot?: SidelinedEvent['cardSnapshot'];
  sourceCardId?: string;
  ctx?: ResolverContext;
  zoneChangeCause?: ZoneChangeCause;
  moveLocation: 'top' | 'bottom';
  faceUpTopCard: boolean;
  isAttacker?: boolean;
  isBlocker?: boolean;
  visibility?: CardVisibility;
  previousState?: MovementPreviousState;
  currentBpBeforeMove?: number;
  currentRequiredEnergyBeforeMove?: number;
  privateGroupDestinationId?: string;
  privateGroupChildren?: CardsUnder[];
  formerUnderCardHost?: FormerUnderCardHost;
  deferTriggers?: MovementLifecycleInput['deferTriggers'];
};

function recordReturnedCardDeparture(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  event: MovedToZoneEvent,
  options: Pick<CardMoveCompletionOptions, 'ctx' | 'previousState'>,
): void {
  const active = G.activeResolution;
  const cause = event.zoneChangeCause;
  if (
    active?.sourceCardId &&
    active.playerId === source.playerId &&
    cause?.category === 'ability' &&
    cause.sourceCardId === active.sourceCardId &&
    isFieldLineZone(source.zone) &&
    event.to === 'hand'
  ) {
    active.lastReturnedCardDeparture = {
      movementIndex: G.turnHistory.events.length - 1,
      context: buildMovementTriggerContext(
        G,
        card,
        source,
        event.to,
        cause.sourceCardId,
        options.ctx,
        cause,
        options.previousState,
      ),
    };
  }
}

function completeCardMove(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string; parentCardId?: string },
  finalToZone: string,
  targetField: Field,
  options: CardMoveCompletionOptions,
) {
  const placementCardId = options.privateGroupDestinationId ?? options.sourceCardId;
  const event = recordCompletedCardMove(
    G,
    card,
    source,
    finalToZone,
    options.zoneChangeCause,
    options.currentBpBeforeMove,
    options.currentRequiredEnergyBeforeMove,
    finalToZone === 'under' ? placementCardId : undefined,
  );
  recordReturnedCardDeparture(G, card, source, event, options);
  const firstPlacementTrigger = G.triggerBuffer.length;
  placeCardInTarget(G, card, finalToZone, targetField, options);
  // A matching attachment watcher and this host's sideline triggers share the cleanup.
  const orderWithUnderCardDeparture =
    finalToZone === 'sidelined' &&
    G.triggerBuffer
      .slice(firstPlacementTrigger)
      .some(
        ({ ability, context }) =>
          ability.timing === 'onSidelined' &&
          context?.underCardMovement?.hostCardId === card.gameCardId,
      );
  queueRevealToDeckBottom(G, card, source, finalToZone, options);
  const { isAttacker = false, isBlocker = false } = options;
  updateCombatStateForMove(G, finalToZone, targetField, isAttacker, isBlocker);
  runCommittedMovementLifecycle(G, card, targetField, {
    ...options,
    event,
    orderWithUnderCardDeparture,
  });
  return event;
}

type PublicHandReveal = NonNullable<
  NonNullable<GameState['activeResolution']>['publicHandReveals']
>[string];

function matchesPublicHandRevealMove(
  reveal: PublicHandReveal,
  source: { playerId: string; zone: string },
  finalToZone: string,
  { moveLocation, zoneChangeCause }: CardMoveCompletionOptions,
): boolean {
  return (
    source.zone === 'hand' &&
    source.playerId === reveal.ownerId &&
    finalToZone === 'deck' &&
    moveLocation === 'bottom' &&
    zoneChangeCause?.category === 'ability' &&
    zoneChangeCause.sourceCardId === reveal.sourceCardId &&
    zoneChangeCause.sourcePlayerId === reveal.sourcePlayerId
  );
}

function queueRevealToDeckBottom(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  finalToZone: string,
  options: CardMoveCompletionOptions,
): void {
  const reveals = G.activeResolution?.publicHandReveals;
  const reveal = reveals?.[card.gameCardId];
  if (!reveals || !reveal) return;
  delete reveals[card.gameCardId];

  if (!matchesPublicHandRevealMove(reveal, source, finalToZone, options)) return;

  // The current move was just recorded. A different movement since the reveal
  // breaks the link even if an alternate movement path returned the card to hand.
  if (
    G.turnHistory.events
      .slice(reveal.nextHistoryIndex, -1)
      .some((event) => event.type === 'movedToZone' && event.cardId === card.gameCardId)
  )
    return;

  triggerAbilities(
    G,
    'onRevealedToDeckBottom',
    {
      playerId: reveal.ownerId,
      turnPlayerId: options.ctx?.triggerContext?.turnPlayerId,
      sourceCardId: card.gameCardId,
      triggeringCardId: card.gameCardId,
      previousZone: 'hand',
      previousPlayerId: reveal.ownerId,
      destinationZone: 'deck',
      revealCause: {
        batchId: reveal.batchId,
        sourceCardId: reveal.sourceCardId,
        sourcePlayerId: reveal.sourcePlayerId,
      },
    },
    options.ctx,
    [card],
    true,
  );
}

function captureSidelinedIdentity(
  G: GameState,
  cardId: string,
  ownerId: string,
): SidelinedEvent['cardSnapshot'] {
  const card = findCardById(G, cardId);
  return card ? snapshotCardIdentity(G, card, ownerId) : undefined;
}

function normalizeZoneChangeCause(
  causeOrReason: ZoneChangeCause | 'battle' | 'ability' | 'cost' | undefined,
  toZone: string,
  sourceCardId?: string,
  ctx?: ResolverContext,
): ZoneChangeCause | undefined {
  if (!causeOrReason) return undefined;
  if (typeof causeOrReason !== 'string') {
    if (causeOrReason.category === 'ability' && ctx) {
      return {
        ...causeOrReason,
        sourcePlayerId: causeOrReason.sourcePlayerId ?? ctx.resolvingPlayerId,
        sourceAbilityId:
          causeOrReason.sourceAbilityId ??
          ctx.sourceAbilityId ??
          ctx.triggerContext?.specificAbilityId,
        timing: causeOrReason.timing ?? ctx.sourceTiming,
      };
    }
    return causeOrReason;
  }

  return normalizeLegacyZoneChangeCause(
    causeOrReason,
    toZone,
    buildZoneChangeCauseMetadata(sourceCardId, ctx),
  );
}

function buildZoneChangeCauseMetadata(
  sourceCardId?: string,
  ctx?: ResolverContext,
): Omit<ZoneChangeCause, 'category' | 'kind'> {
  if (!ctx) {
    return { sourceCardId };
  }
  const triggerContext = ctx.triggerContext;
  return {
    sourceCardId,
    sourcePlayerId: ctx.resolvingPlayerId,
    sourceAbilityId: ctx.sourceAbilityId || triggerContext?.specificAbilityId,
    timing: ctx.sourceTiming,
    movementBatchId: triggerContext?.movementBatchId,
    battleResult: triggerContext?.battleResult,
    attackerCardId: triggerContext?.attackerCardId,
    blockerCardId: triggerContext?.blockerCardId,
  };
}

function normalizeLegacyZoneChangeCause(
  causeOrReason: 'battle' | 'ability' | 'cost',
  toZone: string,
  metadata: Omit<ZoneChangeCause, 'category' | 'kind'>,
): ZoneChangeCause {
  const kind = getLegacyZoneChangeKind(causeOrReason, toZone);
  return {
    category: causeOrReason,
    kind,
    ...metadata,
  };
}

function getLegacyZoneChangeKind(
  causeOrReason: 'battle' | 'ability' | 'cost',
  toZone: string,
): ZoneChangeCause['kind'] | undefined {
  if (toZone !== 'sidelined') return undefined;
  if (causeOrReason === 'battle') return 'battleDefeat';
  if (causeOrReason === 'ability') return 'directSideline';
  return 'paidCost';
}

function resolvePreparedMove(
  G: GameState,
  source: SourceContainer,
  input: MovementInput,
  cause: ZoneChangeCause | undefined,
): MovementResult {
  const replacementResult = prepareMoveCardReplacement(
    G,
    input.cardId,
    input.destinationZone,
    source,
    input.sourceCardId,
    cause,
    input.context,
    input.moveLocation,
    input.faceUpTopCard,
    input.options,
  );
  return replacementResult
    ? { kind: 'pending', resolution: replacementResult }
    : attemptOrdinaryPlacement(G, input);
}
