import { registryGameMethod, withRegistryMoves } from './movement/registryGameMethod';
import { withoutRegistryProjection } from './movement/cardRegistryTransition';
import { cardStorage } from './movement/cardStorage';
import { redactHandReservation } from './privateHandView';
import { OpponentRandomPlugin } from './opponentRandom';
import { findCardContainer } from './effectResolver/queries/findCardContainer';
import { redactOrderedDecks, redactPrivateWindowHandSelections } from './privateLookView';
import { setTurnPhase } from './turnPhase';
import { getDecisionOwner } from './decisionOwnership';
import type { Ctx, Game, PhaseConfig } from 'boardgame.io';
import type { GameState } from '../types/gameState';
import { setupStage, ensureTurnOrderRolls } from './stages';
import { playPhase } from './phases/play';
import { sharedMoves } from './stages/sharedMoves';
import { setupGame, type SetupData, type DeckDefaults } from './setupGame';
import { withoutLocalMoves } from './withoutLocalMoves';
import { getDeckSizeError } from '@engine/utils/decks';
import { setCardsVisibilityForZone } from './visibility';
import { getGameEndState } from './gameEnd';
import { redactPrivateDepartureState } from './privateDepartureView';
import { projectLegacyResolvedEffects } from './attributes/projectLegacyResolvedAttributes';
import { LegacyKeywordStatePlugin } from './attributes/legacyKeywordState';
import { FlatRaidUndoPlugin } from './flatRaidUndo';
import { redactPrivateDrawLabels } from './gameLogCards';
import {
  getCurrentDeckWindowId,
  getDeckWindowDecisionOwnerId,
} from './effectResolver/deckWindow/ownership';
import type { DeckWindowState } from '../types/actions/deckWindow';

/**
 * Removes an opponent's private deck-window identities from the state sent to
 * this client. Resolution state remains authoritative on the server; this is
 * solely a player-view projection and never mutates the supplied game state.
 */
export function redactPrivateDeckWindowState(
  G: GameState,
  playerID: string | null,
  ctx?: Ctx,
): GameState {
  const active = G.activeResolution;
  if (!active) return G;
  const isResolver = active.playerId === playerID;
  const hidden = hiddenDeckWindowIds(active, playerID);
  // Seeing a window never grants access to the resolver's earlier results.
  const restrictResults = hidden.length > 0 || (!isResolver && hasPrivateWindow(active));
  if (!restrictResults && !needsResultRedaction(active, isResolver)) return projectPromptWindow(G);

  const view = { ...active };
  if (hidden.length > 0) view.deckWindows = { ...active.deckWindows };
  const redacted = { ...G, activeResolution: view };
  const privateIds = restrictResults ? removeHiddenWindows(G, view, hidden) : new Set<string>();
  redactPrivateResultReferences(view, playerID, privateIds);
  if (!restrictResults) return projectPromptWindow(redacted);
  redactMovementResult(view, privateIds, isResolver, playerID);
  redactDeckTargets(G, view, privateIds, playerID, ctx);
  return redacted;
}

type Resolution = NonNullable<GameState['activeResolution']>;

function projectPromptWindow(G: GameState): GameState {
  const active = G.activeResolution!;
  const id = getCurrentDeckWindowId(active);
  if (!id || id === active.activeDeckWindowId || !active.deckWindows?.[id]) return G;
  return { ...G, activeResolution: { ...active, activeDeckWindowId: id } };
}

export function hiddenDeckWindowIds(active: Resolution, playerID: string | null) {
  return Object.entries(active.deckWindows ?? {})
    .filter(
      ([, window]) =>
        window.visibility === 'look' &&
        (window.viewerId ?? window.privateViewerId ?? active.playerId) !== playerID,
    )
    .map(([id]) => id);
}

function hasPrivateWindow(active: Resolution) {
  return Object.values(active.deckWindows ?? {}).some((window) => window.visibility === 'look');
}

function needsResultRedaction(active: Resolution, isResolver: boolean) {
  return !isResolver && (active.savedBpReferences || active.completedActionResults);
}

function canSeeWindowMovement(
  view: Resolution,
  window: DeckWindowState | undefined,
  playerID: string | null,
): boolean {
  return (
    !!window &&
    window.privateViewerId === playerID &&
    visibleWindowCardIds(window).has(view.lastMovedCardId ?? '')
  );
}

function redactMovementResult(
  view: Resolution,
  privateIds: Set<string>,
  isResolver: boolean,
  playerID: string | null,
) {
  const window = view.deckWindows?.[getCurrentDeckWindowId(view) ?? ''];
  const canSeeMovement = isResolver || canSeeWindowMovement(view, window, playerID);
  if (canSeeMovement && (!view.lastMovedCardId || !privateIds.has(view.lastMovedCardId))) return;
  view.lastMovedCardId = undefined;
  view.lastMovedCardSourceZone = undefined;
  view.lastMovedCardSourceVisibility = undefined;
  view.lastMovedCardCurrentBp = undefined;
  view.lastMovedCardCurrentRequiredEnergy = undefined;
}

function isPublicCandidate(G: GameState, id: string) {
  const location = findCardContainer(G, id);
  if (!location) return false;
  if (['frontLine', 'energyLine', 'sidelined', 'removal'].includes(location.zone)) return true;
  if (location.zone === 'hand')
    return (
      location.container.some((card) => card.gameCardId === id && !card.privateWindowHandEntry) &&
      G.publicReveals.some((reveal) => reveal.cardId === id)
    );
  return location.container.some((card) => card.gameCardId === id && card.visibility === 'public');
}

function removeHiddenWindows(G: GameState, view: Resolution, hidden: string[]) {
  const ids = hidden.flatMap((id) => view.deckWindows![id].exposedCardIds);
  const privateIds = new Set(ids.filter((id) => !isPublicCandidate(G, id)));
  for (const id of hidden) delete view.deckWindows?.[id];
  view.targetGroups = undefined;

  // Results and history can outlive their window. A later viewer must not
  // receive the previous player's private selection or its derived values.
  view.savedActionResults = undefined;
  view.savedActionResultBps = undefined;
  view.consumedSavedActionResults = undefined;
  view.targetHistory = undefined;
  view.savedAffinityResults = undefined;
  view.savedScalarResults = undefined;
  view.revealedCards = undefined;
  return privateIds;
}

function targetVisibility(G: GameState, playerID: string | null, ctx?: Ctx) {
  // A direct move can exhaust a window without a remainder step marking it complete.
  if (ctx && G.stage === 'pickAbilityTarget') {
    const owner = getDecisionOwner(G, ctx, 'pickAbilityTarget');
    return owner.status === 'owned' && owner.playerID === playerID ? 'prompt' : 'hidden';
  }
  const active = G.activeResolution!;
  const id = getCurrentDeckWindowId(active);
  if (id && !active.deckWindows?.[id]?.isComplete) return 'window';
  return active.playerId === playerID ? 'prompt' : 'hidden';
}

function visibleWindowCardIds(window?: DeckWindowState): Set<string> {
  return new Set(
    window && [...window.cards, ...window.selectedCards].map((card) => card.gameCardId),
  );
}

function canSubmitWindowDecision(G: GameState, viewer: string | null, ctx?: Ctx): boolean {
  if (!viewer) return false;
  if (ctx && G.stage === 'orderDeckCards') {
    const owner = getDecisionOwner(G, ctx, 'orderDeckCards');
    return owner.status === 'owned' && owner.playerID === viewer;
  }
  const resolver = G.activeResolution?.playerId;
  return !!resolver && getDeckWindowDecisionOwnerId(G, resolver) === viewer;
}

function redactDeckTargets(
  G: GameState,
  view: Resolution,
  privateIds: Set<string>,
  playerID: string | null,
  ctx?: Ctx,
) {
  const visibility = targetVisibility(G, playerID, ctx);
  const currentId = getCurrentDeckWindowId(G.activeResolution);
  const current = view.deckWindows?.[currentId ?? ''];
  view.activeDeckWindowId = current?.lookId;
  if (visibility === 'prompt') {
    filterPromptTargets(G, view, privateIds, playerID, visibleWindowCardIds(current));
    return;
  }
  const visible = visibleWindowCardIds(visibility === 'window' ? current : undefined);
  view.validTargets = visible.size ? view.validTargets?.filter((id) => visible.has(id)) : undefined;
  filterWindowSelection(G, view, visible, playerID, ctx);
}

function filterWindowSelection(
  G: GameState,
  view: Resolution,
  visible: Set<string>,
  viewer: string | null,
  ctx?: Ctx,
) {
  const canSelect = visible.size > 0 && canSubmitWindowDecision(G, viewer, ctx);
  view.targets = canSelect ? view.targets?.filter((id) => visible.has(id)) : undefined;
  view.selectedTargets = canSelect
    ? view.selectedTargets?.filter((id) => visible.has(id))
    : undefined;
}

function filterPromptTargets(
  G: GameState,
  view: Resolution,
  privateIds: Set<string>,
  playerID: string | null,
  currentWindowIds: Set<string>,
) {
  // An owner can target a private addition without making it a public reveal.
  const visible = (id: string) => {
    if (currentWindowIds.has(id) || !privateIds.has(id)) return true;
    const location = findCardContainer(G, id);
    return location?.zone === 'hand' && location.playerId === playerID;
  };
  view.targets = view.targets?.filter(visible);
  view.selectedTargets = view.selectedTargets?.filter(visible);
  view.validTargets = view.validTargets?.filter(visible);
}

function redactPrivateResultReferences(
  active: Resolution,
  playerID: string | null,
  privateIds: Set<string>,
): void {
  active.completedActionResults = undefined;
  const decision = active.pendingBpReferenceDecision;
  const reference = decision && active.savedBpReferences?.[decision.resultKey];
  if (
    decision &&
    reference &&
    decision.playerId === playerID &&
    reference.ownerId === playerID &&
    active.playerId === playerID &&
    !privateIds.has(reference.cardId) &&
    !privateIds.has(decision.modifierSourceCardId)
  ) {
    active.savedBpReferences = { [decision.resultKey]: reference };
    return;
  }
  active.savedBpReferences = undefined;
  active.pendingBpReferenceDecision = undefined;
}

function redactPrivateMovementPaymentState(G: GameState, playerId: string | null): GameState {
  const active = G.activeResolution;
  const pending = active?.pendingMoveReplacement;
  if (!pending?.replacement.replacementCost || pending.replacement.playerId === playerId) return G;
  return {
    ...G,
    activeResolution: {
      ...active!,
      pendingMoveReplacement: {
        ...pending,
        selectedPaymentCardIds: undefined,
        replacement: { ...pending.replacement, validReplacementCardIds: [] },
      },
    },
  };
}

function createSetupPhase(): PhaseConfig<GameState> {
  return {
    start: true,
    next: 'play',
    onBegin: ({ G, random }) => {
      setTurnPhase(G, 'setup');
      ensureTurnOrderRolls(G, random);
    },
    turn: {
      activePlayers: { all: 'setup' },
      stages: {
        setup: setupStage,
      },
    },
    onEnd: registryGameMethod(({ G }: { G: GameState }) => {
      // Move 7 cards from deck to life for both players
      cardStorage.replaceZone(G.playerField, 'life', cardStorage.remove(G.playerField.deck, 0, 7));
      setCardsVisibilityForZone(G.playerField.life, 'life');
      setCardsVisibilityForZone(G.playerField.deck, 'deck');

      cardStorage.replaceZone(
        G.playerTwoField,
        'life',
        cardStorage.remove(G.playerTwoField.deck, 0, 7),
      );
      setCardsVisibilityForZone(G.playerTwoField.life, 'life');
      setCardsVisibilityForZone(G.playerTwoField.deck, 'deck');

      G.setupComplete = true;
      G.stage = 'start';
      setTurnPhase(G, 'start');
    }),
  };
}

export function projectPlayerView(
  { G, ctx, playerID }: Parameters<NonNullable<Game<GameState>['playerView']>>[0],
  clone?: (state: GameState) => GameState,
): GameState {
  const projected = projectLegacyResolvedEffects(
    withoutRegistryProjection(G),
    playerID,
    ctx.currentPlayer,
    clone,
  );
  const hands = redactHandReservation(projected, playerID);
  const windows = redactPrivateDeckWindowState(hands, playerID, ctx);
  const departures = redactPrivateDepartureState(windows, playerID);
  const view = redactOrderedDecks(redactPrivateMovementPaymentState(departures, playerID));
  return redactPrivateDrawLabels(redactPrivateWindowHandSelections(view, playerID), playerID);
}

export function createGame(
  defaults: DeckDefaults,
  options: { localMoves?: boolean } = {},
): Game<GameState> {
  const game: Game<GameState> = {
    name: 'union-arena',
    disableUndo: true,
    plugins: [OpponentRandomPlugin, LegacyKeywordStatePlugin, FlatRaidUndoPlugin],
    playerView: projectPlayerView,
    validateSetupData: (data: SetupData | undefined) => {
      if (!data) return;
      return (
        getDeckSizeError(data.playerOneDeck ?? data.p1Deck, data.p1ApCards) ??
        getDeckSizeError(data.p2Deck ?? data.playerTwoDeck, data.p2ApCards)
      );
    },
    setup: (_, data) => setupGame(defaults, data),

    phases: {
      setup: createSetupPhase(),
      play: playPhase,
    },
    moves: {
      ...sharedMoves,
    },

    minPlayers: 2,
    maxPlayers: 2,
    endIf: ({ G, ctx }) => {
      if (ctx.phase === 'setup' || !G.setupComplete) {
        return false;
      }
      const gameEnd = getGameEndState(G, ctx.playOrder);
      return gameEnd ? { winner: gameEnd.winner } : false;
    },
  };
  const registryGame = withRegistryMoves(game);
  return options.localMoves ? registryGame : withoutLocalMoves(registryGame);
}
