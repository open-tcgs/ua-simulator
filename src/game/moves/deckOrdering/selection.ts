import { cardStorage } from '../../movement/cardStorage';
import {
  ActiveResolution,
  CardInstance,
  EffectAction,
  GameState,
  INVALID_MOVE,
  TopDeckDestination,
} from '@core-types';
import {
  finalizeDeckWindowPlacement,
  placeRemainingLookedCardsStep,
  resolveOrderedCards,
} from '../../effectResolver/deckWindow/placement';
import { resolveDestinationTargetId } from '../../effectResolver/queries/resolveDestinationTargetId';
import { playLookedCardsHandler } from '../../actions/playLookedCards';
import { ActionByType } from '../../effectResolver/queries/actionLike';
import { recordPublicRevealBatch } from '../../effectResolver/mutators';
import { getDeckWindowOwnerId } from '../../effectResolver/deckWindow/ownership';
import { placeSelectedWindowCards } from '../../movement/windows';
import { getMoveLookedCardsCandidateIds } from '../../effectResolver/deckWindow/moveLookedCardsCandidates';
import { findCardById } from '../../effectResolver/queries/findCardById';
import { matchesRestrictions } from '../../effectResolver/queries/matchesRestrictions';
import { setSavedActionResult } from '../../actions/saveActionResult';
import {
  getDeckSelectionPropertyValues,
  getDeckSelectionRule,
  isCompleteSelection,
} from '../../queries/deckSelection';

type DeckWindow = NonNullable<ActiveResolution['deckWindows']>[string];
type SelectableDeckWindowAction = ActionByType<'moveLookedCards'> | ActionByType<'playLookedCards'>;

export function handleMoveLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  selectedIds: string[],
  order: string[],
): { selectionCount: number } | typeof INVALID_MOVE {
  if (currentAction.type !== 'moveLookedCards' || !currentAction.lookId) return INVALID_MOVE;

  const deckWindow = active.deckWindows?.[currentAction.lookId];
  if (!deckWindow) return INVALID_MOVE;

  const selection = resolveMoveLookedCardsSelection(
    G,
    playerId,
    active,
    deckWindow,
    currentAction,
    selectedIds,
    order,
  );
  if (selection === INVALID_MOVE) return INVALID_MOVE;
  const { orderedSelectedCards } = selection;
  const deckOwnerId = getDeckWindowOwnerId(deckWindow, playerId);

  const destination = currentAction.destination || 'sidelined';
  const destinationResult = applyMoveLookedCardsDestination(
    G,
    deckOwnerId,
    active,
    deckWindow,
    currentAction,
    destination,
    selectedIds,
    orderedSelectedCards,
  );
  if (!destinationResult) {
    return INVALID_MOVE;
  }

  finalizeMoveLookedCardsSelection(
    G,
    deckOwnerId,
    active,
    deckWindow,
    currentAction,
    destination,
    destinationResult.selectedIds,
    { ...selection, orderedSelectedCards: destinationResult.selectedCards },
  );

  return { selectionCount: destinationResult.selectedCards.length };
}

export function handlePlayLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  selectedIds: string[],
  playPlacement?: 'frontLine' | 'energyLine',
  playMode?: 'play' | 'raid',
): { selectionCount: number } | typeof INVALID_MOVE {
  if (currentAction.type !== 'playLookedCards' || !currentAction.lookId) {
    return INVALID_MOVE;
  }

  const deckWindow = active.deckWindows?.[currentAction.lookId];
  if (!deckWindow) {
    return INVALID_MOVE;
  }

  const validTargetIds = new Set(
    active.validTargets ?? deckWindow.cards.map((card) => card.gameCardId),
  );
  if (
    !isSelectionValid(
      currentAction,
      selectedIds,
      validTargetIds,
      deckWindow.cards,
      G,
      getDeckWindowOwnerId(deckWindow, playerId),
      active.sourceCardId,
    )
  ) {
    return INVALID_MOVE;
  }

  return playLookedCardsHandler(
    G,
    playerId,
    active,
    currentAction,
    selectedIds,
    playPlacement,
    playMode,
  );
}

export function handlePlaceRemainingLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  order: string[],
): { selectionCount: number; stage?: string } | typeof INVALID_MOVE {
  return placeRemainingLookedCardsStep(G, playerId, active, currentAction, order);
}

function recordDestinationChoice(
  G: GameState,
  currentAction: ActionByType<'chooseLookedCardsDestination'>,
  deckWindow: DeckWindow,
  destination: string,
  orderedCards: CardInstance[],
) {
  deckWindow.destinationChoiceResult = {
    chosenDestination: destination as
      | 'top'
      | 'bottom'
      | 'hand'
      | 'sidelined'
      | 'frontLine'
      | 'energyLine'
      | 'removal',
    cardIds: orderedCards.map((card) => card.gameCardId),
    orderMode: currentAction.orderMode,
  };

  if (currentAction.saveResultAs) {
    setSavedActionResult(
      G,
      currentAction.saveResultAs,
      orderedCards.map((card) => card.gameCardId),
    );
  }
}

export function handleChooseLookedCardsDestinationStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  order: string[],
  position: 'top' | 'bottom',
  destinationChoice?: string,
): { selectionCount: number; stage?: string } | typeof INVALID_MOVE {
  if (currentAction.type !== 'chooseLookedCardsDestination') {
    return INVALID_MOVE;
  }

  const deckWindow = active.deckWindows?.[currentAction.lookId];
  if (!deckWindow) {
    return INVALID_MOVE;
  }

  const destination = resolveChosenDestination(currentAction, destinationChoice ?? position);
  if (!isChosenDestinationValid(currentAction, destination)) {
    return INVALID_MOVE;
  }

  if (currentAction.selectedOnly) {
    return chooseStagedCardsDestination(G, active, currentAction, deckWindow, destination, order);
  }

  const orderedCards = resolveOrderedCards(deckWindow.cards, order, currentAction.orderMode);
  if (orderedCards === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  recordDestinationChoice(G, currentAction, deckWindow, destination, orderedCards);

  return finalizeDeckWindowPlacement(G, playerId, active, currentAction.lookId, {
    bucket: 'group',
    destination,
    cards: orderedCards,
    orderMode: currentAction.orderMode ?? 'keep',
    faceUpTopCard: !!currentAction.faceUpOnTop && destination === 'top',
  });
}

function chooseStagedCardsDestination(
  G: GameState,
  active: ActiveResolution,
  action: ActionByType<'chooseLookedCardsDestination'>,
  deckWindow: DeckWindow,
  destination: TopDeckDestination,
  order: string[],
) {
  const cards = resolveOrderedCards(deckWindow.selectedCards, order, action.orderMode);
  if (cards === INVALID_MOVE) return INVALID_MOVE;
  const selectedBucket = deckWindow.orderedBucketResults.find(
    ({ bucket }) => bucket === 'selected',
  );
  const cardIds = cards.map((card) => card.gameCardId);
  if (!selectedBucket || cardIds.length === 0 || new Set(cardIds).size !== cardIds.length) {
    return INVALID_MOVE;
  }

  recordDestinationChoice(G, action, deckWindow, destination, cards);
  selectedBucket.destination = destination;
  selectedBucket.cardIds = cardIds;
  selectedBucket.orderMode = action.orderMode ?? 'keep';
  selectedBucket.faceUpTopCard = !!action.faceUpOnTop && destination === 'top';
  active.actionIndex = (active.actionIndex ?? 0) + 1;
  return { selectionCount: cards.length };
}

/** Confirm-time validation using the shared pure deck-selection query. */
export function isSelectionValid(
  currentAction: SelectableDeckWindowAction,
  selectedIds: string[],
  validTargetIds: Set<string>,
  availableCards: CardInstance[],
  G?: GameState,
  ownerId?: string,
  sourceCardId?: string,
): boolean {
  const rule = getDeckSelectionRule(currentAction, validTargetIds.size);
  return isCompleteSelection(
    selectedIds,
    validTargetIds,
    rule,
    getDeckSelectionPropertyValues(availableCards, rule, G, ownerId, sourceCardId),
  );
}

function resolveMoveLookedCardsSelection(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: DeckWindow,
  currentAction: ActionByType<'moveLookedCards'>,
  selectedIds: string[],
  order: string[],
): { remainingCards: CardInstance[]; orderedSelectedCards: CardInstance[] } | typeof INVALID_MOVE {
  const validTargetIds = new Set(
    getMoveLookedCardsCandidateIds(G, active, currentAction, active.playerId ?? playerId),
  );
  if (
    !isSelectionValid(
      currentAction,
      selectedIds,
      validTargetIds,
      deckWindow.cards,
      G,
      getDeckWindowOwnerId(deckWindow, playerId),
      active.sourceCardId,
    )
  ) {
    return INVALID_MOVE;
  }

  const { selectedCards, remainingCards } = partitionDeckWindowCards(deckWindow.cards, selectedIds);
  const orderedSelectedCards = getOrderedSelectedCards(
    selectedCards,
    selectedIds,
    order,
    deckWindow.cards.map((card) => card.gameCardId),
  );
  return orderedSelectedCards === INVALID_MOVE
    ? INVALID_MOVE
    : { remainingCards, orderedSelectedCards };
}

function partitionDeckWindowCards(cards: CardInstance[], selectedIds: string[]) {
  const selectedSet = new Set(selectedIds);
  const selectedCards: CardInstance[] = [];
  const remainingCards: CardInstance[] = [];

  for (const card of cards) {
    if (selectedSet.has(card.gameCardId)) {
      selectedCards.push(card);
    } else {
      remainingCards.push(card);
    }
  }

  return { selectedCards, remainingCards };
}

function getOrderedSelectedCards(
  selectedCards: CardInstance[],
  selectedIds: string[],
  order: string[],
  availableIds: string[],
): CardInstance[] | typeof INVALID_MOVE {
  const orderedSelectedIds = order.length > 0 ? order : selectedIds;
  if (
    new Set(orderedSelectedIds).size !== orderedSelectedIds.length ||
    orderedSelectedIds.some((id) => !availableIds.includes(id))
  ) {
    return INVALID_MOVE;
  }
  const selectedCardMap = new Map(selectedCards.map((card) => [card.gameCardId, card]));
  const selectedIdSet = new Set(selectedIds);
  const selectedOrderIds =
    order.length > 0
      ? orderedSelectedIds.filter((id) => selectedIdSet.has(id))
      : orderedSelectedIds;
  if (selectedOrderIds.length !== selectedIds.length) return INVALID_MOVE;
  const orderedSelectedCards = selectedOrderIds
    .map((id) => selectedCardMap.get(id))
    .filter((card): card is CardInstance => Boolean(card));

  return orderedSelectedCards.length === selectedCards.length ? orderedSelectedCards : INVALID_MOVE;
}

function applyMoveLookedCardsDestination(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: DeckWindow,
  currentAction: ActionByType<'moveLookedCards'>,
  destination: string,
  selectedIds: string[],
  orderedSelectedCards: CardInstance[],
): { selectedCards: CardInstance[]; selectedIds: string[] } | null {
  if (destination === 'top' || destination === 'bottom') {
    if (
      !storeSelectedOrderedBucket(
        deckWindow,
        currentAction,
        destination,
        selectedIds,
        orderedSelectedCards,
      )
    ) {
      return null;
    }
    return { selectedCards: orderedSelectedCards, selectedIds };
  }

  const destinationCardId = getMoveLookedCardsDestinationId(active, currentAction);
  if (
    !isSavedDestinationValid(G, active, currentAction, destination, destinationCardId, playerId)
  ) {
    return null;
  }
  const selectedCards = placeSelectedWindowCards(G, {
    playerId,
    destination,
    sourceCardId: active.sourceCardId,
    destinationCardId,
    cards: orderedSelectedCards,
    suppressHandReveal: isPrivateDeckWindowHandMove(deckWindow, destination),
    sourceZone: deckWindow.sourceZone,
    sourceEdge: deckWindow.sourceEdge,
    sourcePlayerId: active.playerId ?? playerId,
    originalCardIds: deckWindow.exposedCardIds,
  });
  return { selectedCards, selectedIds: selectedCards.map((card) => card.gameCardId) };
}

function getMoveLookedCardsDestinationId(
  active: ActiveResolution,
  action: ActionByType<'moveLookedCards'>,
): string | undefined {
  return resolveDestinationTargetId(active, action.destinationTarget, active.sourceCardId);
}

function isSavedDestinationValid(
  G: GameState,
  active: ActiveResolution,
  currentAction: ActionByType<'moveLookedCards'>,
  destination: string,
  destinationCardId: string | undefined,
  playerId: string,
): boolean {
  if (typeof currentAction.destinationTarget !== 'object') return true;
  if (destination !== 'under' || !destinationCardId || !currentAction.destinationRestrictions) {
    return false;
  }

  const destinationCard = findCardById(G, destinationCardId);
  return (
    !!destinationCard &&
    matchesRestrictions(destinationCard, currentAction.destinationRestrictions, {
      G,
      sourceCardId: active.sourceCardId,
      playerId: active.playerId ?? playerId,
    })
  );
}

function isPrivateDeckWindowHandMove(deckWindow: DeckWindow, destination: string): boolean {
  return deckWindow.visibility === 'look' && destination === 'hand';
}

function shouldRecordSelectedHandReveal(
  deckWindow: DeckWindow,
  currentAction: ActionByType<'moveLookedCards'>,
  destination: string,
): boolean {
  return (
    isPrivateDeckWindowHandMove(deckWindow, destination) &&
    currentAction.selectedVisibility !== 'private'
  );
}

function finalizeMoveLookedCardsSelection(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: DeckWindow,
  currentAction: ActionByType<'moveLookedCards'>,
  destination: string,
  selectedIds: string[],
  selection: { remainingCards: CardInstance[]; orderedSelectedCards: CardInstance[] },
) {
  if (shouldRecordSelectedHandReveal(deckWindow, currentAction, destination)) {
    recordPublicRevealBatch(
      G,
      selection.orderedSelectedCards.map((card) => card.gameCardId),
      playerId,
      {
        sourceCardId: active.sourceCardId,
        reason: 'revealEffect',
        deckWindow: {
          lookId: deckWindow.lookId ?? currentAction.lookId,
          cards: selection.orderedSelectedCards,
        },
        from: 'deck',
        to: destination,
        turnPlayerId: active.turnPlayerId,
      },
    );
  } else if (
    deckWindow.privateViewerId &&
    isPrivateDeckWindowHandMove(deckWindow, destination) &&
    currentAction.selectedVisibility === 'private' &&
    selectedIds.length
  ) {
    G.privateDeckWindowHandCardIds = [
      ...new Set([...(G.privateDeckWindowHandCardIds ?? []), ...selectedIds]),
    ];
  }
  cardStorage.replaceZone(deckWindow, 'cards', selection.remainingCards);
  cardStorage.replaceZone(deckWindow, 'selectedCards', selection.orderedSelectedCards);
  deckWindow.selectedCardIds = [...selectedIds];
  deckWindow.selectedCount = selectedIds.length;
  deckWindow.remainingCardIds = selection.remainingCards.map((card) => card.gameCardId);
  active.activeDeckWindowId = currentAction.lookId;
}

function storeSelectedOrderedBucket(
  deckWindow: DeckWindow,
  currentAction: ActionByType<'moveLookedCards'>,
  destination: 'top' | 'bottom',
  selectedIds: string[],
  orderedSelectedCards: CardInstance[],
): boolean {
  if (
    currentAction.orderMode === 'chooseOrder' &&
    orderedSelectedCards.length !== selectedIds.length
  ) {
    return false;
  }

  const orderedSelectedIds = orderedSelectedCards.map((card) => card.gameCardId);
  if (
    orderedSelectedIds.some((id) => !selectedIds.includes(id)) ||
    new Set(orderedSelectedIds).size !== orderedSelectedIds.length
  ) {
    return false;
  }

  deckWindow.orderedBucketResults = deckWindow.orderedBucketResults.filter(
    (bucket) => bucket.bucket !== 'selected',
  );
  deckWindow.orderedBucketResults.push({
    bucket: 'selected',
    destination,
    cardIds: orderedSelectedIds,
    orderMode: currentAction.orderMode ?? 'keep',
  });
  return true;
}

function resolveChosenDestination(
  currentAction: ActionByType<'chooseLookedCardsDestination'>,
  requestedDestination: string,
) {
  return currentAction.choices?.includes(requestedDestination as TopDeckDestination)
    ? (requestedDestination as TopDeckDestination)
    : currentAction.choices?.[0];
}

function isChosenDestinationValid(
  currentAction: ActionByType<'chooseLookedCardsDestination'>,
  destination?: TopDeckDestination,
): destination is TopDeckDestination {
  return !!destination && !!(currentAction.choices ?? []).includes(destination);
}

export const isDeckWindowSelectionValid = isSelectionValid;
