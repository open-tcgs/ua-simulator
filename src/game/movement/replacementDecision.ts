import { findCardAbilityById } from '../selectors/cardRuntime';
import type { DepartureReplacementCost } from '../../types/actions/replacementEffect';
import type { PendingMoveReplacement } from '../../types/gameState/resolution/pendingMoveReplacement';
import {
  matchesActiveResolutionDecisionToken,
  type ResolutionDecisionToken,
} from '../../types/gameState/resolution/resolutionDecision';
import type { GameState } from '../../types/gameState/state';
import { INVALID_MOVE } from '../../types/integrations/boardgameio';
import { reviseResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import { markAbilityUsed } from '../effectResolver/mutators/markAbilityUsed';
import { payCost } from '../effectResolver/mutators/payCost';
import { canAffordCost } from '../effectResolver/queries/canAffordCost';
import { findCardById } from '../effectResolver/queries/findCardById';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { getPositiveFieldCardIds } from '../effectResolver/queries/fieldBp';
import { getSidelineReplacementCandidate } from '../effectResolver/queries/sidelineReplacementCandidates';
import { getSidelineReplacementPaymentCard } from '../effectResolver/queries/sidelineReplacementPayment';
import type { ResolutionResult } from '../effectResolver/types';
import {
  commitMoveCard,
  commitReplacementPaymentMove,
  moveRaidTopOnlyToSideline,
} from './movement';
import {
  getLineOverflowOffer,
  canMoveRaidTopOnlyToSideline,
  canPayOfferedMovementReplacement,
} from './replacements';
import { refreshTopDeckVisibility } from '../visibility';
import { takeCardsFromPile } from './piles';
import { getAttachmentHost, placeCardUnderTarget } from './stackTopology';
import { commitSidelineReplacementPayment } from './stacks';

type ReplacementAcceptance =
  | { kind: 'failedPayment'; pending: PendingMoveReplacement }
  | {
      kind: 'resume';
      pending: PendingMoveReplacement;
      suppressCountIncrement: boolean;
      runFollowUp: boolean;
    }
  | { kind: 'paid'; pending: PendingMoveReplacement; positiveFieldCardIds: string[] }
  | { kind: 'waiting'; resolution: ResolutionResult }
  | typeof INVALID_MOVE;

export function commitMovementReplacementDecision(
  G: GameState,
  playerId: string,
  cardId: string,
  expectedDecision?: ResolutionDecisionToken,
): ReplacementAcceptance {
  if (!matchesReplacementDecision(G, expectedDecision)) return INVALID_MOVE;
  const pending = G.activeResolution?.pendingMoveReplacement;
  if (
    !pending ||
    pending.replacement.playerId !== playerId ||
    !pending.replacement.validReplacementCardIds.includes(cardId)
  )
    return INVALID_MOVE;
  if (pending.replacement.replacementCost) {
    return acceptDeparturePayment(G, cardId, pending, pending.replacement.replacementCost);
  }
  if (isPaidSidelineReplacement(pending)) {
    return acceptPaidSidelineReplacement(G, playerId, cardId, pending);
  }

  if (!isRaidTopReplacementReady(G, pending)) return INVALID_MOVE;
  if (!canPayOfferedMovementReplacement(G, pending, cardId)) {
    return { kind: 'failedPayment', pending };
  }
  return commitAcceptedReplacement(G, cardId, pending);
}

function acceptDeparturePayment(
  G: GameState,
  cardId: string,
  pending: PendingMoveReplacement,
  replacementCost: DepartureReplacementCost,
): ReplacementAcceptance {
  const active = G.activeResolution;
  const { playerId, sourceCardId } = pending.replacement;
  if (!active || pending.phase === 'paying') return INVALID_MOVE;
  if (!canPayOfferedMovementReplacement(G, pending, cardId)) {
    return { kind: 'failedPayment', pending };
  }

  const selected = [...(pending.selectedPaymentCardIds ?? []), cardId];
  if (new Set(selected).size !== selected.length) return INVALID_MOVE;
  if (selected.length < replacementCost.sidelineCount) {
    pending.selectedPaymentCardIds = selected;
    pending.replacement.validReplacementCardIds =
      pending.replacement.validReplacementCardIds.filter((id) => id !== cardId);
    active.resolutionDecision = reviseResolutionDecision(active.resolutionDecision);
    return {
      kind: 'waiting',
      resolution: { status: 'WAITING_FOR_INPUT', stage: 'pickMoveReplacement', playerId },
    };
  }

  if (!canAffordCost(G, replacementCost, sourceCardId, playerId, selected)) {
    return { kind: 'failedPayment', pending };
  }
  const ability = getReplacementAbility(G, pending);
  const positiveFieldCardIds = getPositiveFieldCardIds(G);
  pending.phase = 'paying';
  if (payCost(G, replacementCost, sourceCardId, playerId, selected) !== true) return INVALID_MOVE;
  active.pendingMoveReplacement = undefined;
  pending.selectedPaymentCardIds = undefined;
  pending.replacement.validReplacementCardIds = [];
  if (ability) markAbilityUsed(G, ability, playerId);
  return { kind: 'paid', pending, positiveFieldCardIds };
}

export function getDeclinedMovementReplacement(
  G: GameState,
  playerId: string,
  expectedDecision?: ResolutionDecisionToken,
): PendingMoveReplacement | undefined {
  if (!matchesReplacementDecision(G, expectedDecision)) return undefined;
  const pending = G.activeResolution?.pendingMoveReplacement;
  return pending && canDeclineReplacement(pending, playerId) ? pending : undefined;
}

function commitAcceptedReplacement(
  G: GameState,
  cardId: string,
  pending: PendingMoveReplacement,
): ReplacementAcceptance {
  const underCard = ['underCardSidelineInstead', 'placeTopDeckUnderInstead'].includes(
    pending.replacement.effectType,
  );
  const replacesSelf = [
    'moveToEnergyInstead',
    'sidelineRaidTopInstead',
    'removeSelfInstead',
  ].includes(pending.replacement.effectType);
  const { originalMove, replacement } = pending;
  const ability = getReplacementAbility(G, pending);
  if (!replacesSelf && !payAcceptedSubstitute(G, cardId, pending))
    return { kind: 'failedPayment', pending };
  if (!applyRaidTopReplacement(G, pending)) return INVALID_MOVE;
  if (G.activeResolution) G.activeResolution.pendingMoveReplacement = undefined;
  if (ability && replacement.effectType !== 'moveToEnergyInstead')
    markAbilityUsed(G, ability, replacement.playerId);
  if (underCard)
    return { kind: 'resume', pending, suppressCountIncrement: true, runFollowUp: false };
  if (replacement.destinationZone) {
    const resolution = commitReplacementMove(
      G,
      originalMove.cardId,
      replacement.destinationZone,
      pending,
    );
    if (resolution) return { kind: 'waiting', resolution };
  }

  return { kind: 'resume', pending, suppressCountIncrement: replacesSelf, runFollowUp: true };
}

/** A private payment must not expose the card via a reveal, a public move
 * receipt, or the interrupted ability's lastMovedCard. */
function attachBlindPayment(G: GameState, hostId: string, playerId: string): boolean {
  if (!getAttachmentHost(G, hostId)) return false;
  const deck = getPlayerField(G, playerId).deck;
  const [card] = takeCardsFromPile(deck, 1);
  if (!card) return false;
  placeCardUnderTarget(G, card, hostId, 'private', undefined);
  refreshTopDeckVisibility(deck);
  return true;
}

function payAcceptedSubstitute(
  G: GameState,
  cardId: string,
  pending: PendingMoveReplacement,
): boolean {
  const { originalMove, replacement } = pending;
  if (replacement.effectType === 'placeTopDeckUnderInstead')
    return attachBlindPayment(G, cardId, replacement.playerId);
  const destinationZone =
    replacement.effectType === 'underCardSidelineInstead'
      ? (replacement.destinationZone ?? 'sidelined')
      : 'sidelined';
  return (
    commitReplacementPaymentMove(
      G,
      cardId,
      destinationZone,
      originalMove.sourceCardId,
      originalMove.cause,
      originalMove.moveLocation,
      originalMove.faceUpTopCard,
      replacement.effectType === 'sidelineOtherInstead',
    ).kind === 'moved'
  );
}

function acceptPaidSidelineReplacement(
  G: GameState,
  playerId: string,
  cardId: string,
  pending: PendingMoveReplacement,
): ReplacementAcceptance {
  if (pending.replacement.playerId !== playerId || pending.phase === 'paying') return INVALID_MOVE;
  if (!revalidatePaidReplacement(G, pending, cardId)) return { kind: 'failedPayment', pending };

  const source = getPaidReplacementSource(pending);
  const positiveFieldCardIds = getPositiveFieldCardIds(G);
  const paymentCard = getSidelineReplacementPaymentCard(
    G,
    pending.replacement.sourceCardId,
    pending.replacement.playerId,
    source,
    cardId,
  );
  if (!paymentCard) return { kind: 'failedPayment', pending };
  if (G.activeResolution)
    G.activeResolution.pendingMoveReplacement = { ...pending, phase: 'paying' };
  const paid = commitSidelineReplacementPayment(
    G,
    pending.replacement.sourceCardId,
    pending.replacement.playerId,
    source,
    paymentCard.gameCardId,
    {
      sourceAbilityId: pending.replacement.abilityId,
      turnPlayerId: pending.originalMove.turnPlayerId,
    },
  );
  if (!paid) return { kind: 'failedPayment', pending };

  if (G.activeResolution) G.activeResolution.pendingMoveReplacement = undefined;
  const ability = pending.replacement.providerAbility;
  if (ability) markAbilityUsed(G, ability, pending.replacement.playerId);
  return { kind: 'paid', pending, positiveFieldCardIds };
}

function isRecordedOpponentAbilityCause(G: GameState, pending: PendingMoveReplacement): boolean {
  const cause = pending.originalMove.cause;
  if (cause?.category === 'battle') return true;
  if (cause?.category !== 'ability') return false;
  const ownerId = pending.replacement.playerId;
  const primaryPlayerId = G.playerId ?? '0';
  const secondaryPlayerId = G.playerTwoId ?? '1';
  if (ownerId !== primaryPlayerId && ownerId !== secondaryPlayerId) return false;
  const opponentControllerId = ownerId === primaryPlayerId ? secondaryPlayerId : primaryPlayerId;
  return cause.sourcePlayerId === opponentControllerId;
}

function isRaidTopReplacementReady(G: GameState, pending: PendingMoveReplacement): boolean {
  const effectType = pending.replacement.effectType;
  if (effectType !== 'raidTopSidelineInstead' && effectType !== 'sidelineRaidTopInstead')
    return true;
  const baseCardId = pending.replacement.directRaidBaseCardId;
  return (
    !!baseCardId &&
    canMoveRaidTopOnlyToSideline(G, pending.originalMove.cardId, baseCardId) &&
    (effectType === 'sidelineRaidTopInstead' || isRecordedOpponentAbilityCause(G, pending))
  );
}

function applyRaidTopReplacement(G: GameState, pending: PendingMoveReplacement): boolean {
  const effectType = pending.replacement.effectType;
  if (effectType !== 'raidTopSidelineInstead' && effectType !== 'sidelineRaidTopInstead')
    return true;
  const baseCardId = pending.replacement.directRaidBaseCardId;
  return (
    !!baseCardId &&
    moveRaidTopOnlyToSideline(
      G,
      pending.originalMove.cardId,
      baseCardId,
      pending.originalMove.sourceCardId,
      pending.originalMove.cause,
      effectType === 'sidelineRaidTopInstead',
    )
  );
}

function commitReplacementMove(
  G: GameState,
  cardId: string,
  destinationZone: string,
  pending: PendingMoveReplacement,
): ResolutionResult | void {
  if (pending.replacement.effectType === 'moveToEnergyInstead') {
    const resolution = commitMoveCard(G, cardId, destinationZone, cardId, undefined, {
      category: 'ability',
      sourceCardId: cardId,
      sourcePlayerId: pending.replacement.playerId,
    });
    if (resolution && G.pendingPlayCard) {
      G.pendingPlayCard.energyReplacement = pending;
      G.pendingPlayCard.requiredMovement = true;
    }
    return resolution;
  }
  return commitMoveCard(
    G,
    cardId,
    destinationZone,
    pending.originalMove.sourceCardId,
    undefined,
    pending.originalMove.cause,
    pending.originalMove.moveLocation,
    pending.originalMove.faceUpTopCard ?? false,
    undefined,
    pending.replacement.effectType === 'removeSelfInstead'
      ? { removeRaidBaseId: pending.replacement.directRaidBaseCardId }
      : undefined,
  );
}

export function validateLineOverflowChoice(
  G: GameState,
  playerId: string,
  expectedDecision?: ResolutionDecisionToken,
  acceptedId?: string,
) {
  if (!matchesReplacementDecision(G, expectedDecision)) return;
  const pending = G.activeResolution?.pendingMoveReplacement;
  if (!pending?.lineOverflow || pending.replacement.playerId !== playerId) return;
  if (G.pendingPlayCard?.cardId !== pending.lineOverflow.incomingCardId) return;
  const targetId = pending.originalMove.cardId;
  if (acceptedId !== undefined && !validOverflowAcceptance(G, pending, acceptedId)) return;
  return targetId;
}

function validOverflowAcceptance(
  G: GameState,
  pending: PendingMoveReplacement,
  acceptedId: string,
): boolean {
  return (
    acceptedId === pending.originalMove.cardId &&
    getLineOverflowOffer(G, acceptedId)?.abilityId === pending.replacement.abilityId
  );
}

function matchesReplacementDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  const active = G.activeResolution;
  return (
    !!(active?.resolutionDecision || active?.triggerSubstitutionDecision) &&
    matchesActiveResolutionDecisionToken(active, G.stage ?? '', expectedDecision)
  );
}

function getReplacementAbility(G: GameState, pending: PendingMoveReplacement) {
  const source = findCardById(G, pending.replacement.sourceCardId);
  return (
    findCardAbilityById(source, pending.replacement.abilityId, G) ??
    pending.replacement.providerAbility
  );
}

function isPaidSidelineReplacement(pending: PendingMoveReplacement): boolean {
  return (
    pending.replacement.effectType === 'sidelineSourceInstead' ||
    pending.replacement.effectType === 'sidelineRaidBaseInstead'
  );
}

function getPaidReplacementSource(pending: PendingMoveReplacement): 'source' | 'raidBase' {
  return pending.replacement.effectType === 'sidelineRaidBaseInstead' ? 'raidBase' : 'source';
}

function revalidatePaidReplacement(
  G: GameState,
  pending: PendingMoveReplacement,
  cardId: string,
): boolean {
  const source = findCardById(G, pending.replacement.sourceCardId);
  if (!source || !pending.replacement.providerAbility) return false;
  const zone = getProviderFieldZone(G, pending.replacement.playerId, source.gameCardId);
  if (!zone) return false;
  const protectedCard = findCardById(G, pending.originalMove.cardId);
  if (!protectedCard) return false;
  const candidate = getSidelineReplacementCandidate(
    G,
    protectedCard,
    { playerId: pending.replacement.playerId, zone },
    'sidelined',
    pending.originalMove.cause,
    pending.originalMove.turnPlayerId,
    pending.bypassReplacementSourceIds ?? [],
    pending.replacement.sourceCardId,
  );
  if (!candidate) return false;
  return (
    candidate.sourceCardId === pending.replacement.sourceCardId &&
    candidate.abilityId === pending.replacement.abilityId &&
    candidate.effectType === pending.replacement.effectType &&
    candidate.validReplacementCardIds.includes(cardId)
  );
}

function getProviderFieldZone(
  G: GameState,
  playerId: string,
  cardId: string,
): 'frontLine' | 'energyLine' | undefined {
  const field = getPlayerField(G, playerId);
  if (field.frontLine.some((card) => card?.gameCardId === cardId)) return 'frontLine';
  if (field.energyLine.some((card) => card?.gameCardId === cardId)) return 'energyLine';
  return undefined;
}

function canDeclinePaidReplacement(pending: PendingMoveReplacement, playerId: string): boolean {
  return pending.replacement.playerId === playerId && pending.phase !== 'paying';
}

function canDeclineReplacement(pending: PendingMoveReplacement, playerId: string): boolean {
  const requiresOwner =
    pending.replacement.replacementCost ||
    isPaidSidelineReplacement(pending) ||
    pending.replacement.effectType === 'moveToEnergyInstead' ||
    pending.replacement.effectType === 'placeTopDeckUnderInstead' ||
    pending.replacement.effectType === 'removeSelfInstead';
  return !requiresOwner || canDeclinePaidReplacement(pending, playerId);
}
