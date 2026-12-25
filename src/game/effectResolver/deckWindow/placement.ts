import { cardStorage } from '../../movement/cardStorage';
import { ActiveResolution, CardInstance, EffectAction, GameState, INVALID_MOVE } from '@core-types';
import type { DeckWindowState } from '../../../types/actions/deckWindow';
import { isMovementRestricted } from '../queries/isMovementRestricted';
import { finishCurrentAndTryNext } from '../logic/pendingAbility/utils';
import { returnToChoiceAfterPreChoiceActions } from '../logic/pendingAbility/phases/iterateActions';
import { continueAfterPendingPlaySelection } from './pendingPlay';
import { getDeckWindowOwnerId } from './ownership';
import { setSavedActionResult } from '../../actions/saveActionResult';
import { placeDetachedWindowCard, placeWindowBucket } from '../../movement/windows';

export function moveCardToZone(
  G: GameState,
  playerId: string,
  card: CardInstance,
  targetZone: string,
  sourceCardId?: string,
  destinationCardId?: string,
  options?: {
    suppressHandReveal?: boolean;
    sourceZone?: DeckWindowState['sourceZone'];
    sourcePlayerId?: string;
  },
): boolean {
  return placeDetachedWindowCard(G, {
    playerId,
    card,
    destination: targetZone,
    sourceCardId,
    destinationCardId,
    ...options,
  });
}

export function resolveOrderedCards(
  availableCards: CardInstance[],
  order: string[],
  orderMode?: 'keep' | 'chooseOrder',
): CardInstance[] | typeof INVALID_MOVE {
  if (orderMode === 'chooseOrder' && order.length !== availableCards.length) {
    return INVALID_MOVE;
  }

  if (order.length === 0) {
    return availableCards;
  }

  if (new Set(order).size !== order.length) return INVALID_MOVE;
  const cardMap = new Map(availableCards.map((card) => [card.gameCardId, card]));
  const orderedCards = order
    .map((id) => cardMap.get(id))
    .filter((card): card is CardInstance => Boolean(card));

  return orderedCards.length === availableCards.length ? orderedCards : INVALID_MOVE;
}

export function cleanupResolution(G: GameState, playerId: string) {
  const active = G.activeResolution;
  if (!active) return;

  cardStorage.replaceZone(active, 'revealedCards', undefined);

  const actions = active.ability?.actions ?? [];
  const actionIndex = active.actionIndex ?? actions.length;
  const hasMoreActions = actionIndex < actions.length;

  if (!hasMoreActions) {
    const pending = G.pendingAbilities[0];
    if (
      pending &&
      returnToChoiceAfterPreChoiceActions(G, pending, active.lastActionResultCount ?? 0)
    ) {
      return;
    }
    finishCurrentAndTryNext(G, playerId);
  }
}

export function finalizeDeckWindowPlacement(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  lookId: string,
  bucket: {
    bucket: 'remaining' | 'group';
    destination: string;
    cards: CardInstance[];
    orderMode: 'keep' | 'chooseOrder';
    faceUpTopCard?: boolean;
  },
): { selectionCount: number; stage?: string } | typeof INVALID_MOVE {
  const deckWindow = active.deckWindows?.[lookId];
  if (!deckWindow) {
    return INVALID_MOVE;
  }

  storeOrderedBucketResult(deckWindow, bucket);
  applyOrderedBuckets(G, getDeckWindowOwnerId(deckWindow, playerId), active, deckWindow);

  // A held play selection deliberately survives remainder placement. Keep the
  // selected instance in the resolution container and return to the selection
  // action so the public move can offer play or hand without a hand round-trip.
  if (deckWindow.heldCardId && deckWindow.heldActionIndex !== undefined) {
    cardStorage.replaceZone(deckWindow, 'cards', []);
    deckWindow.remainingCardIds = [];
    active.activeDeckWindowId = lookId;
    active.actionIndex = deckWindow.heldActionIndex;
    active.validTargets = [deckWindow.heldCardId];
    return { selectionCount: deckWindow.selectedCount };
  }

  finalizeDeckWindowState(active, deckWindow, lookId);
  const pendingPlayResult = continueAfterPendingPlaySelection(
    G,
    playerId,
    active,
    deckWindow.selectedCount,
  );
  if (pendingPlayResult) {
    return pendingPlayResult;
  }
  cleanupResolution(G, playerId);

  return { selectionCount: deckWindow.selectedCount };
}

function storeOrderedBucketResult(
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  bucket: {
    bucket: 'remaining' | 'group';
    destination: string;
    cards: CardInstance[];
    orderMode: 'keep' | 'chooseOrder';
    faceUpTopCard?: boolean;
  },
) {
  deckWindow.orderedBucketResults = deckWindow.orderedBucketResults.filter(
    (entry) => entry.bucket !== bucket.bucket,
  );
  deckWindow.orderedBucketResults.push({
    bucket: bucket.bucket,
    destination: bucket.destination as
      | 'top'
      | 'bottom'
      | 'hand'
      | 'sidelined'
      | 'frontLine'
      | 'energyLine'
      | 'removal'
      | 'under'
      | 'life',
    cardIds: bucket.cards.map((card) => card.gameCardId),
    orderMode: bucket.orderMode,
    faceUpTopCard: bucket.faceUpTopCard,
  });
}

function applyOrderedBuckets(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
) {
  const cardsById = new Map(
    [...deckWindow.selectedCards, ...deckWindow.cards].map((card) => [card.gameCardId, card]),
  );
  const orderedBuckets = [...deckWindow.orderedBucketResults];
  const destinationOrder = [
    'hand',
    'sidelined',
    'frontLine',
    'energyLine',
    'removal',
    'bottom',
    'top',
    'life',
  ];

  orderedBuckets
    .sort(
      (left, right) =>
        destinationOrder.indexOf(left.destination) - destinationOrder.indexOf(right.destination),
    )
    .forEach((placement) => {
      const cards = placement.cardIds
        .map((id) => cardsById.get(id))
        .filter((card): card is CardInstance => Boolean(card));
      placeWindowBucket(G, {
        playerId,
        cards,
        destination: placement.destination,
        faceUpTopCard: placement.faceUpTopCard ?? false,
        sourceCardId: active.sourceCardId,
        destinationCardId: active.sourceCardId,
        suppressHandReveal: deckWindow.visibility === 'reveal',
        sourceZone: deckWindow.sourceZone,
        sourceEdge: deckWindow.sourceEdge,
        sourcePlayerId: active.playerId,
        originalCardIds: deckWindow.exposedCardIds,
      });
    });
}

function finalizeDeckWindowState(
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  lookId: string,
) {
  cardStorage.replaceZone(deckWindow, 'cards', []);
  deckWindow.remainingCardIds = [];
  deckWindow.isComplete = true;
  active.activeDeckWindowId = lookId;
  active.actionIndex = (active.actionIndex || 0) + 1;
}

export function placeRemainingLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  order: string[],
): { selectionCount: number; stage?: string } | typeof INVALID_MOVE {
  if (currentAction.type !== 'placeRemainingLookedCards' || !currentAction.lookId) {
    return INVALID_MOVE;
  }

  const deckWindow = active.deckWindows?.[currentAction.lookId];
  if (!deckWindow) {
    return INVALID_MOVE;
  }

  const orderedCards = resolveOrderedCards(deckWindow.cards, order, currentAction.orderMode);
  if (orderedCards === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  const savedCards = getPlacementEligibleCards(
    G,
    playerId,
    active,
    deckWindow,
    currentAction.destination || 'top',
    orderedCards,
  );
  if (currentAction.saveResultAs) {
    setSavedActionResult(
      G,
      currentAction.saveResultAs,
      savedCards.map((card) => card.gameCardId),
    );
  }

  return finalizeDeckWindowPlacement(G, playerId, active, currentAction.lookId, {
    bucket: 'remaining',
    destination: currentAction.destination || 'top',
    cards: orderedCards,
    orderMode: currentAction.orderMode ?? 'keep',
  });
}

function getPlacementEligibleCards(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  destination: string,
  cards: CardInstance[],
): CardInstance[] {
  if (deckWindow.sourceZone !== 'life' || destination !== 'sidelined') return cards;
  return cards.filter(
    (card) =>
      !isMovementRestricted(
        G,
        card,
        playerId,
        destination,
        { category: 'ability', sourcePlayerId: active.playerId ?? playerId },
        deckWindow.sourceZone,
      ),
  );
}
