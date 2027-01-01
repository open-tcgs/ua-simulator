import { cardStorage } from './cardStorage';
import type { CardInstance } from '../atoms/runtimeCard';
import type { DeckEdge } from '../../types/primitives/deckEdge';
import type { GameState } from '../../types/gameState/state';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import { canEnterFieldZone } from '../effectResolver/queries/canEnterFieldZone';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import { isMovementRestricted } from '../effectResolver/queries/isMovementRestricted';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { placeCardInSideline } from './sidelineEntry';
import { recordMovedToZoneEvent } from './events';
import { runCommittedMovementLifecycle } from './lifecycle';
import { resolveTurnPhase } from '../turnPhase';
import {
  refreshTopDeckVisibility,
  setCardVisibilityForZone,
  setCardVisibilityPublic,
} from '../visibility';
import { attachRevealedCard, getAttachmentHost } from './stackTopology';
import { placeCardsInDeck, takeCardsFromPile } from './piles';
import { captureCardLabel } from '../gameLogCards';
import type {
  WindowBatchRequest,
  WindowBucketRequest,
  WindowExtractionRequest,
  WindowPlacementRequest,
  WindowPlayStagingRequest,
} from './contracts';

export function extractWindowCards(
  G: GameState,
  request: WindowExtractionRequest,
): CardInstance[] | undefined {
  const { playerId, sourceZone, count } = request;
  const field = getPlayerField(G, playerId);
  const source = sourceZone === 'life' ? field.life : field.deck;
  const requested = count === 'all' ? source.length : count;
  const edge = sourceZone === 'deck' ? request.sourceEdge : undefined;
  const cards = takeCardsFromPile(source, requested, edge);
  if (cards.length === 0) return undefined;
  if (sourceZone === 'deck') refreshTopDeckVisibility(field.deck);
  return edge === 'bottom' ? cards : cards.reverse();
}

export function stageWindowCardForPlay(G: GameState, request: WindowPlayStagingRequest): void {
  if (request.destination === 'resolution') {
    cardStorage.insert(G.resolution, [setCardVisibilityPublic(request.card)]);
  } else {
    cardStorage.insert(getPlayerField(G, request.playerId).hand, [request.card]);
  }
}

/** Undo an uncommitted hand staging without emitting a hand movement. */
export function returnStagedWindowCard(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
): void {
  if (!pending.lookedCardReturnEdge || pending.fromZone !== 'hand') return;
  const field = getPlayerField(G, pending.playerId);
  const index = field.hand.findIndex((card) => card.gameCardId === pending.cardId);
  if (index < 0) return;
  placeCardsInDeck(
    field.deck,
    cardStorage.remove(field.hand, index, 1),
    pending.lookedCardReturnEdge,
  );
}

function handleMoveToSidelined(
  G: GameState,
  playerId: string,
  card: CardInstance,
  sourceCardId?: string,
  sourceZone?: 'deck' | 'life',
) {
  const field = getPlayerField(G, playerId);
  const from = sourceZone ?? 'revealed';
  const phase = resolveTurnPhase(G);
  const active = G.activeResolution;
  const zoneChangeCause: ZoneChangeCause | undefined =
    sourceZone && active?.ability && sourceCardId
      ? {
          category: 'ability',
          kind: 'directSideline',
          sourceCardId,
          sourcePlayerId: active.playerId,
          sourceAbilityId: active.ability.id,
          timing: active.ability.timing,
        }
      : undefined;
  placeCardInSideline(G, field, card, from, sourceCardId);
  G.turnHistory.sidelinedThisTurn = true;
  const movement = { cardId: card.gameCardId, playerId, from, zoneChangeCause };
  G.turnHistory.events.push(
    { type: 'movedToZone', ...movement, to: 'sidelined', phase },
    { type: 'sidelined', ...movement, sourceCardId },
  );
  if (zoneChangeCause) {
    triggerAbilities(G, 'onSidelined', {
      playerId,
      turnPlayerId: getTurnPlayerId(G),
      triggeringCardId: card.gameCardId,
      causeCardId: sourceCardId,
      previousZone: from,
      destinationZone: 'sidelined',
      previousPlayerId: playerId,
      phase,
      reason: 'ability',
      zoneChangeCause,
    });
  }
}

function handleMoveToHand(G: GameState, request: WindowPlacementRequest) {
  const { playerId, card, sourceCardId, suppressHandReveal, sourceZone, privateWindowHandEntry } =
    request;
  const field = getPlayerField(G, playerId);
  const handCard = setCardVisibilityForZone(card, 'hand');
  cardStorage.insert(field.hand, [handCard]);
  if (privateWindowHandEntry) {
    cardStorage.replaceAt(field.hand, field.hand.length - 1, {
      ...handCard,
      privateWindowHandEntry: true,
    });
  }
  const zoneChangeCause = getWindowHandMovementCause(G, request);
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: card.gameCardId,
    playerId,
    from: sourceZone ?? 'revealed',
    to: 'hand',
    phase: resolveTurnPhase(G),
    ...(privateWindowHandEntry ? { privateWindowHandEntry: true } : {}),
    ...(zoneChangeCause ? { zoneChangeCause } : {}),
  });

  if (!suppressHandReveal) {
    G.lastPublicReveal = {
      cardId: card.gameCardId,
      playerId,
      timestamp: Date.now(),
      sourceCardId,
    };
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: card.gameCardId,
      playerId,
      sourceCardId,
    });
  }
}

function getWindowHandMovementCause(
  G: GameState,
  { sourceZone, sourceCardId }: WindowPlacementRequest,
): ZoneChangeCause | undefined {
  const active = G.activeResolution;
  const ability = active?.ability;
  if (!sourceZone || !sourceCardId || !active || !ability) return undefined;
  return {
    category: 'ability',
    sourceCardId,
    sourcePlayerId: active.playerId,
    sourceAbilityId: ability.id,
    timing: ability.timing,
  };
}

function handleMoveToRemoval(
  G: GameState,
  playerId: string,
  card: CardInstance,
  sourceCardId?: string,
  sourceZone?: 'deck' | 'life',
) {
  const field = getPlayerField(G, playerId);
  const removedCard = setCardVisibilityPublic(card);
  cardStorage.insert(field.removal, [removedCard]);
  const active = G.activeResolution;
  const ability = active?.ability;
  const cause: ZoneChangeCause | undefined =
    sourceCardId && active && ability
      ? {
          category: 'ability',
          sourceCardId,
          sourcePlayerId: active.playerId,
          sourceAbilityId: ability.id,
          timing: ability.timing,
        }
      : undefined;
  const event = recordMovedToZoneEvent(
    G,
    card.gameCardId,
    sourceZone ?? 'revealed',
    'removal',
    playerId,
    cause,
  );
  runCommittedMovementLifecycle(G, removedCard, field, { event, sourceCardId });
}

function restoreCardsToLife(G: GameState, playerId: string, cards: CardInstance[]) {
  const field = getPlayerField(G, playerId);
  const phase = resolveTurnPhase(G);
  for (const card of cards) {
    cardStorage.insert(field.life, [setCardVisibilityForZone(card, 'life')]);
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: card.gameCardId,
      playerId,
      from: 'revealed',
      to: 'life',
      phase,
    });
  }
}

function handleMoveToEnergyLine(G: GameState, playerId: string, card: CardInstance) {
  const field = getPlayerField(G, playerId);
  cardStorage.insert(field.energyLine, [card]);
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: card.gameCardId,
    playerId,
    from: 'revealed',
    to: 'energyLine',
    phase: resolveTurnPhase(G),
  });
}

function placeCardUnder(
  G: GameState,
  playerId: string,
  card: CardInstance,
  sourceCardId?: string,
  destinationCardId?: string,
): boolean {
  const hostId = destinationCardId ?? sourceCardId;
  if (!hostId || hostId === card.gameCardId) return false;
  const parentCard = getAttachmentHost(G, hostId);
  if (!parentCard) return false;
  attachRevealedCard(parentCard, card);
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: card.gameCardId,
    playerId,
    from: 'revealed',
    to: 'under',
    toHost: captureCardLabel(parentCard),
    phase: resolveTurnPhase(G),
  });
  return true;
}

export function placeDetachedWindowCard(G: GameState, request: WindowPlacementRequest): boolean {
  const {
    playerId,
    card,
    destination: targetZone,
    sourceCardId,
    destinationCardId,
    ...options
  } = request;
  if (isLifeOriginMovementRestricted(G, playerId, card, targetZone, options)) return false;
  if (!canEnterFieldZone(G, card, playerId, targetZone)) {
    return false;
  }

  switch (targetZone) {
    case 'under':
      return placeCardUnder(G, playerId, card, sourceCardId, destinationCardId);
    case 'sidelined':
      handleMoveToSidelined(G, playerId, card, sourceCardId, options?.sourceZone);
      break;
    case 'hand':
      handleMoveToHand(G, request);
      break;
    case 'energyLine':
      handleMoveToEnergyLine(G, playerId, card);
      break;
    case 'removal':
      handleMoveToRemoval(G, playerId, card, sourceCardId, options.sourceZone);
      break;
    default:
      placeCardInSideline(G, getPlayerField(G, playerId), card, 'revealed', sourceCardId);
      break;
  }

  return true;
}

function isLifeOriginMovementRestricted(
  G: GameState,
  playerId: string,
  card: CardInstance,
  targetZone: string,
  options?: { sourceZone?: 'deck' | 'life'; sourcePlayerId?: string },
): boolean {
  return (
    options?.sourceZone === 'life' &&
    isMovementRestricted(
      G,
      card,
      playerId,
      targetZone,
      { category: 'ability', sourcePlayerId: options.sourcePlayerId ?? playerId },
      options.sourceZone,
    )
  );
}

export function placeWindowBucket(G: GameState, request: WindowBucketRequest): void {
  const { playerId, cards, destination, faceUpTopCard } = request;

  if (destination === 'bottom') {
    placeCardsInDeck(getPlayerField(G, playerId).deck, cards, 'bottom');
    return;
  }

  if (destination === 'top') {
    placeCardsInDeck(getPlayerField(G, playerId).deck, cards, 'top', faceUpTopCard);
    return;
  }

  if (destination === 'life') {
    restoreCardsToLife(G, playerId, cards);
    return;
  }

  placeSelectedWindowCards(G, request);
}

export function placeSelectedWindowCards(
  G: GameState,
  request: WindowBatchRequest,
): CardInstance[] {
  const { cards, originalCardIds, sourceEdge, ...placement } = request;
  const selectedCards: CardInstance[] = [];
  const rejectedCards: CardInstance[] = [];
  for (const card of cards) {
    const moved = placeDetachedWindowCard(G, { ...placement, card });
    (moved ? selectedCards : rejectedCards).push(card);
  }
  if (rejectedCards.length > 0) {
    if (
      sourceEdge === 'bottom' ||
      (placement.destination === 'under' && placement.sourceZone !== 'life')
    ) {
      const positions = new Map(originalCardIds.map((id, index) => [id, index]));
      const position = (card: CardInstance) =>
        positions.get(card.gameCardId) ?? originalCardIds.length;
      rejectedCards.sort((first, second) => position(first) - position(second));
    }
    restoreRejectedWindowCards(
      G,
      placement.playerId,
      rejectedCards,
      placement.sourceZone,
      originalCardIds,
      sourceEdge,
    );
  }
  return selectedCards;
}

function restoreRejectedWindowCards(
  G: GameState,
  playerId: string,
  cards: CardInstance[],
  sourceZone: 'deck' | 'life' | undefined,
  originalCardIds: string[],
  sourceEdge: DeckEdge = 'top',
): void {
  if (sourceZone === 'life') {
    restoreRejectedLifeWindowCards(G, playerId, cards, originalCardIds);
    return;
  }
  placeCardsInDeck(getPlayerField(G, playerId).deck, cards, sourceEdge);
}

/** Roll back rejected moves using the window's original top-first life order. */
function restoreRejectedLifeWindowCards(
  G: GameState,
  playerId: string,
  cards: CardInstance[],
  originalCardIds: string[],
): void {
  const field = getPlayerField(G, playerId);
  const originalPosition = new Map(originalCardIds.map((id, index) => [id, index]));
  // Include earlier rollbacks from this window so separate selections/buckets
  // cannot change the relative order of cards that never left life legally.
  const restored = field.life.filter((card) => originalPosition.has(card.gameCardId));
  const untouched = field.life.filter((card) => !originalPosition.has(card.gameCardId));
  restored.push(...cards.map((card) => setCardVisibilityForZone(card, 'life')));
  restored.sort(
    (a, b) =>
      (originalPosition.get(b.gameCardId) ?? -1) - (originalPosition.get(a.gameCardId) ?? -1),
  );
  cardStorage.replaceZone(field, 'life', [...untouched, ...restored]);
}
