import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { cardStorage } from '../movement/cardStorage';
import {
  ActiveResolution,
  CardInstance,
  GameState,
  INVALID_MOVE,
  PlayLookedCardsAction,
} from '@core-types';
import {
  checkFieldPlayRestrictions,
  getPlayerField,
  hasRaidTargets,
} from '../effectResolver/queries';
import { getEffectPlayValidDestinations } from '../effectResolver/queries/checkPlayRestrictions';
import { getDeckWindowOwnerId } from '../effectResolver/deckWindow/ownership';
import { stageWindowCardForPlay } from '../movement/windows';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import { recordPublicRevealBatch } from '../effectResolver/mutators';
import { getActiveSavedResultOwner, initializeCompletedActionResult } from './saveActionResult';

export function playLookedCardsHandler(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: PlayLookedCardsAction,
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

  const selected = resolveSelectedLookedCard(deckWindow.cards, selectedIds);
  if (selected === null) {
    initializeCompletedActionResult(G, currentAction.saveResultAs, 'play');
    recordEmptyLookedCardSelection(active, currentAction, deckWindow);
    return { selectionCount: 0 };
  }
  if (selected === INVALID_MOVE) return INVALID_MOVE;
  const { selectedCard, remainingCards } = selected;
  const deckOwnerId = getDeckWindowOwnerId(deckWindow, playerId);
  const isRaid = prepareLookedCard(
    G,
    playerId,
    active,
    deckWindow,
    currentAction,
    selectedCard,
    deckOwnerId,
    playPlacement,
    playMode,
  );
  if (isRaid === INVALID_MOVE) return INVALID_MOVE;

  cardStorage.replaceZone(deckWindow, 'cards', remainingCards);
  cardStorage.replaceZone(deckWindow, 'selectedCards', [selectedCard]);
  deckWindow.selectedCardIds = [selectedCard.gameCardId];
  deckWindow.selectedCount = 1;
  if (currentAction.holdForDisposition) {
    deckWindow.heldCardId = selectedCard.gameCardId;
    deckWindow.heldActionIndex = active.actionIndex ?? 0;
  }
  deckWindow.remainingCardIds = remainingCards.map((card) => card.gameCardId);
  active.activeDeckWindowId = currentAction.lookId;

  return { selectionCount: 1 };
}

function prepareLookedCard(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  action: PlayLookedCardsAction,
  selectedCard: CardInstance,
  deckOwnerId: string,
  playPlacement: 'frontLine' | 'energyLine' | undefined,
  playMode: 'play' | 'raid' | undefined,
): boolean | typeof INVALID_MOVE {
  if (!canPrepareLookedCard(G, selectedCard, deckOwnerId, action)) return INVALID_MOVE;
  const isRaid = resolveLookedCardRaidMode(G, deckOwnerId, selectedCard, action, playMode);
  if (isRaid === INVALID_MOVE) return INVALID_MOVE;
  if (
    !action.holdForDisposition &&
    !isRaid &&
    playPlacement &&
    resolveCardDefinition(selectedCard).type !== 'event' &&
    !getEffectPlayValidDestinations(G, selectedCard, deckOwnerId, false, playPlacement).length
  ) {
    return INVALID_MOVE;
  }
  initializeCompletedActionResult(G, action.saveResultAs, 'play');
  prepareSelectedLookedCard(
    G,
    playerId,
    active,
    deckWindow,
    action,
    selectedCard,
    deckOwnerId,
    playPlacement,
    isRaid,
  );
  return isRaid;
}

function resolveSelectedLookedCard(
  cards: CardInstance[],
  selectedIds: string[],
): { selectedCard: CardInstance; remainingCards: CardInstance[] } | null | typeof INVALID_MOVE {
  const selectedId = selectedIds[0];
  if (!selectedId) return null;
  if (selectedIds.length > 1) return INVALID_MOVE;
  const { selectedCards, remainingCards } = partitionDeckWindowCards(cards, selectedIds);
  return selectedCards.length === 1
    ? { selectedCard: selectedCards[0], remainingCards }
    : INVALID_MOVE;
}

function canPrepareLookedCard(
  G: GameState,
  card: CardInstance,
  deckOwnerId: string,
  action: PlayLookedCardsAction,
): boolean {
  return action.holdForDisposition || checkFieldPlayRestrictions(G, card, deckOwnerId);
}

function prepareSelectedLookedCard(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  action: PlayLookedCardsAction,
  selectedCard: CardInstance,
  deckOwnerId: string,
  playPlacement: 'frontLine' | 'energyLine' | undefined,
  isRaid: boolean,
): void {
  if (!action.holdForDisposition) {
    stageLookedCardForPlay(G, active, deckOwnerId, selectedCard, action, playPlacement, isRaid);
    if (G.pendingPlayCard && shouldReturnToBottom(active, deckWindow)) {
      G.pendingPlayCard.lookedCardReturnEdge = 'bottom';
    }
    return;
  }

  // Keep the exact instance out of hand while the remainder is ordered. The
  // resolution container gives the normal play mutators a real source zone
  // without exposing a simulated hand entry.
  stageWindowCardForPlay(G, { destination: 'resolution', card: selectedCard });
  recordPublicRevealBatch(G, [selectedCard.gameCardId], playerId, {
    sourceCardId: active.sourceCardId,
    reason: 'revealEffect',
    deckWindow: { lookId: deckWindow.lookId ?? action.lookId, cards: [selectedCard] },
    from: 'deck',
    to: 'resolution',
    turnPlayerId: active.turnPlayerId,
  });
}

function shouldReturnToBottom(
  active: ActiveResolution,
  window: NonNullable<ActiveResolution['deckWindows']>[string],
): boolean {
  if (window.sourceEdge !== 'bottom') return false;
  const remainder = active.ability?.actions
    .slice((active.actionIndex ?? 0) + 1)
    .find(
      (action) => action.type === 'placeRemainingLookedCards' && action.lookId === window.lookId,
    );
  return remainder?.type === 'placeRemainingLookedCards' && remainder.destination === 'bottom';
}

function recordEmptyLookedCardSelection(
  active: ActiveResolution,
  currentAction: PlayLookedCardsAction,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
) {
  cardStorage.replaceZone(deckWindow, 'selectedCards', []);
  deckWindow.selectedCardIds = [];
  deckWindow.selectedCount = 0;
  deckWindow.remainingCardIds = deckWindow.cards.map((card) => card.gameCardId);
  active.activeDeckWindowId = currentAction.lookId;
}

function resolveLookedCardRaidMode(
  G: GameState,
  playerId: string,
  selectedCard: CardInstance,
  currentAction: PlayLookedCardsAction,
  playMode?: 'play' | 'raid',
): boolean | typeof INVALID_MOVE {
  const hasLegalBase =
    hasRaidTargets(getPlayerField(G, playerId), selectedCard, { G, playerId }).length > 0;
  // Existing resolver callers encode an automatic Raid with `raid: true` when
  // a legal base exists. Interactive clients may explicitly choose ordinary
  // play instead.
  const isRaid = playMode ? playMode === 'raid' : !!currentAction.raid && hasLegalBase;
  return isRaid && (!currentAction.raid || !hasLegalBase) ? INVALID_MOVE : isRaid;
}

export function stageLookedCardForPlay(
  G: GameState,
  active: ActiveResolution,
  playerId: string,
  selectedCard: CardInstance,
  currentAction: PlayLookedCardsAction,
  playPlacement?: 'frontLine' | 'energyLine',
  isRaid = false,
  sourceZone: 'hand' | 'resolution' = 'hand',
) {
  if (sourceZone === 'hand') {
    stageWindowCardForPlay(G, { destination: 'hand', card: selectedCard, playerId });
  }

  const ignoreEnergy = currentAction.restrictions?.ignoreEnergy;
  const ignoreAp = currentAction.restrictions?.ignoreAp;
  const paySelectedCardCost = currentAction.paySelectedCardCost;

  G.pendingPlayCard = {
    cardId: selectedCard.gameCardId,
    resting: currentAction.playState === 'resting',
    playerId,
    playMode: 'effect',
    autoPlacement: playPlacement,
    fromZone: sourceZone,
    originalSourceZone: 'deck',
    zoneChangeCause: {
      category: 'ability',
      sourceCardId: active.sourceCardId,
      sourcePlayerId: active.playerId,
      sourceAbilityId: active.ability?.id,
      timing: active.ability?.timing,
    },
    isRaid,
    ignoreEnergy,
    ignoreAp,
    paySelectedCardCost,
    saveResultAs: currentAction.saveResultAs,
    savedResultOwner: getActiveSavedResultOwner(G),
    resolutionDecision: createResolutionDecision(),
  };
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
