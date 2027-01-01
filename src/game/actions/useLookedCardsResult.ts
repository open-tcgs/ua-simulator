import { EffectAction, GameState, UseLookedCardsResultAction } from '@core-types';

function setLastMovedCard(G: GameState, cardId?: string) {
  if (!G.activeResolution) return;
  G.activeResolution.lastMovedCardId = cardId;
  G.activeResolution.lastMovedCardSourceZone = cardId ? 'deck' : undefined;
  G.activeResolution.lastMovedCardSourceVisibility = undefined;
  G.activeResolution.lastMovedCardCurrentBp = undefined;
  G.activeResolution.lastMovedCardCurrentRequiredEnergy = undefined;
}

function getSelectedCardsResult(G: GameState, action: UseLookedCardsResultAction): number {
  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return 0;
  }

  setLastMovedCard(G, deckWindow.selectedCardIds[0]);
  return deckWindow.selectedCardIds.length;
}

function getRemainingCardsResult(G: GameState, action: UseLookedCardsResultAction): number {
  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return 0;
  }

  setLastMovedCard(G, deckWindow.remainingCardIds[0]);
  return deckWindow.remainingCardIds.length;
}

function getRevealedCardsResult(G: GameState, action: UseLookedCardsResultAction): number {
  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return 0;
  }

  setLastMovedCard(G, deckWindow.revealResult?.topCardId);
  return deckWindow.revealResult?.cardIds.length ?? 0;
}

function getTopRevealedCardResult(G: GameState, action: UseLookedCardsResultAction): number {
  const deckWindow = G.activeResolution?.deckWindows?.[action.lookId];
  if (!deckWindow) {
    return 0;
  }

  setLastMovedCard(G, deckWindow.revealResult?.topCardId);
  if (G.activeResolution && deckWindow.revealResult?.topCardReference) {
    G.activeResolution.lastRevealedCardReference = deckWindow.revealResult.topCardReference;
  }
  return deckWindow.revealResult?.topCardId ? 1 : 0;
}

const RESULT_HANDLERS = {
  selectedCards: getSelectedCardsResult,
  remainingCards: getRemainingCardsResult,
  revealedCards: getRevealedCardsResult,
  topRevealedCard: getTopRevealedCardResult,
} as const;

export const useLookedCardsResultHandler = (G: GameState, action: EffectAction): number => {
  if (action.type !== 'useLookedCardsResult' || !action.lookId) {
    return 0;
  }
  const lookedAction = action as UseLookedCardsResultAction;

  const deckWindow = G.activeResolution?.deckWindows?.[lookedAction.lookId];
  if (!deckWindow) {
    return 0;
  }

  if (lookedAction.source === 'selectedCount') {
    return deckWindow.selectedCount;
  }

  const source = lookedAction.source;
  const handler =
    source && source in RESULT_HANDLERS
      ? RESULT_HANDLERS[source as keyof typeof RESULT_HANDLERS]
      : undefined;
  return handler ? handler(G, lookedAction) : 0;
};
