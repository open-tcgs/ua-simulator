import { cardStorage } from '../movement/cardStorage';
import {
  ActiveResolution,
  CardInstance,
  EffectAction,
  GameState,
  LookAtTopDeckAction,
  TopDeckVisibility,
} from '@core-types';
import { getOpponentRandomStream } from '../opponentRandom';
import { setSavedActionResult } from './saveActionResult';
import { getEffectiveCount } from '../effectResolver/queries';
import { resolveDeckWindowOwnerId } from '../effectResolver/deckWindow/ownership';
import { extractWindowCards, stageWindowCardForPlay } from '../movement/windows';
import { recordPublicRevealBatch } from '../effectResolver/mutators/recordPublicReveal';

export const lookAtTopDeckHandler = (
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number = 0,
  context?: import('../effectResolver/types').ResolverContext,
): number => {
  if (action.type !== 'lookAtTopDeck' || !action.lookId) {
    return 0;
  }

  const stream = getOpponentRandomStream(G);
  if (action.chooser && !stream) return 0;
  const deckOwnerId = resolveDeckWindowOwnerId(G, playerId, action.deckOwner);
  const sourceZone = action.sourceZone ?? 'deck';
  const count = getEffectiveCount(G, action, sourceCardId, playerId) ?? 1;
  const cards = extractWindowCards(G, {
    playerId: deckOwnerId,
    sourceZone,
    sourceEdge: action.sourceEdge,
    count,
  });
  if (!cards) return 0;
  const exposedCardIds = cards.map((card) => card.gameCardId);

  const active = getOrCreateActiveResolution(G, playerId, sourceCardId);
  const viewerId = resolveDeckWindowOwnerId(G, playerId, action.viewer);
  openDeckWindow(active, action, deckOwnerId, viewerId, sourceZone, cards, exposedCardIds);
  active.activeDeckWindowId = action.lookId;
  rememberPrivateDeckCards(G, active, action);

  if (action.chooser) {
    pickRandomWindowCard(G, active, action, deckOwnerId, stream!, context);
    return 1;
  }

  recordLookedCardsReveal(
    G,
    action,
    exposedCardIds,
    deckOwnerId,
    sourceCardId,
    sourceZone,
    cards,
    context,
  );

  return 0;
};

function rememberPrivateDeckCards(
  G: GameState,
  active: ActiveResolution,
  action: LookAtTopDeckAction,
) {
  if (
    action.visibility === 'look' &&
    action.sourceZone !== 'life' &&
    (action.viewer === 'opponent' || action.deckOwner === 'opponent')
  ) {
    // Keep returned cards hidden even after the source leaves play.
    G.privateLookRemainders = [
      ...new Set([
        ...(G.privateLookRemainders ?? []),
        ...Object.values(active.deckWindows ?? {})
          .filter((window) => window.visibility === 'look' && window.sourceZone === 'deck')
          .flatMap((window) => window.exposedCardIds),
      ]),
    ];
  }
}

function pickRandomWindowCard(
  G: GameState,
  active: ActiveResolution,
  action: LookAtTopDeckAction,
  owner: string,
  stream: () => number,
  context?: import('../effectResolver/types').ResolverContext,
) {
  const window = active.deckWindows![action.lookId];
  const index = Math.floor(stream() * window.cards.length);
  const [card] = cardStorage.remove(window.cards, index, 1);
  const chooser = resolveDeckWindowOwnerId(G, owner, 'opponent');
  window.randomChooserId = chooser;
  cardStorage.replaceZone(window, 'selectedCards', [card]);
  window.selectedCardIds = [card.gameCardId];
  window.selectedCount = 1;
  window.remainingCardIds = window.cards.map((c) => c.gameCardId);
  G.privateLookRemainders = [
    ...new Set([...(G.privateLookRemainders ?? []), ...window.remainingCardIds]),
  ];
  setSavedActionResult(G, action.saveResultAs, window.selectedCardIds);
  stageWindowCardForPlay(G, { destination: 'resolution', card });
  const batch = recordPublicRevealBatch(G, window.selectedCardIds, owner, {
    sourceCardId: active.sourceCardId,
    reason: 'revealEffect',
    deckWindow: { lookId: action.lookId, cards: [card], randomChooserId: chooser },
    from: 'deck',
    to: 'resolution',
    turnPlayerId: context?.triggerContext?.turnPlayerId,
    resolverContext: context,
  });
  window.revealResult = {
    cardIds: [card.gameCardId],
    topCardId: card.gameCardId,
    historyBatchId: batch,
  };
}

function recordLookedCardsReveal(
  G: GameState,
  action: LookAtTopDeckAction,
  cardIds: string[],
  deckOwnerId: string,
  sourceCardId: string,
  sourceZone: 'deck' | 'life',
  cards: CardInstance[],
  context?: import('../effectResolver/types').ResolverContext,
): void {
  const reveal = G.activeResolution?.deckWindows?.[action.lookId]?.revealResult;
  if (!reveal) return;
  reveal.historyBatchId = recordPublicRevealBatch(G, cardIds, deckOwnerId, {
    sourceCardId,
    reason: 'revealEffect',
    deckWindow: { lookId: action.lookId!, cards },
    from: sourceZone,
    turnPlayerId: context?.triggerContext?.turnPlayerId,
    resolverContext: context,
  });
}

function getOrCreateActiveResolution(
  G: GameState,
  playerId: string,
  sourceCardId: string,
): ActiveResolution {
  return (G.activeResolution ??= { playerId, sourceCardId });
}

function openDeckWindow(
  active: ActiveResolution,
  action: LookAtTopDeckAction,
  deckOwnerId: string,
  viewerId: string,
  sourceZone: 'deck' | 'life',
  cards: CardInstance[],
  exposedCardIds: string[],
) {
  const visibility = getTopDeckVisibility(action.visibility);
  const deckWindows = (active.deckWindows ??= {});
  deckWindows[action.lookId] = {
    lookId: action.lookId,
    deckOwnerId,
    ...(visibility === 'look' && action.viewer === 'opponent' ? { viewerId } : {}),
    visibility,
    sourceZone,
    ...(action.sourceEdge ? { sourceEdge: action.sourceEdge } : {}),
    cards,
    exposedCardIds,
    selectedCards: [],
    selectedCardIds: [],
    selectedCount: 0,
    remainingCardIds: [...exposedCardIds],
    revealResult:
      visibility === 'reveal'
        ? {
            cardIds: [...exposedCardIds],
            topCardId: exposedCardIds[0],
          }
        : undefined,
    orderedBucketResults: [],
  };
}

function getTopDeckVisibility(visibility: LookAtTopDeckAction['visibility']): TopDeckVisibility {
  return visibility === 'reveal' ? 'reveal' : 'look';
}
