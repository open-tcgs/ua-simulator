import { cardStorage } from './movement/cardStorage';
import { redactHandReservation } from './privateHandView';
import { OpponentRandomPlugin } from './opponentRandom';
import { redactPrivateLookRemainders } from './privateLookView';
import { setTurnPhase } from './turnPhase';
import type { Game, PhaseConfig } from 'boardgame.io';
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

/**
 * Removes an opponent's private deck-window identities from the state sent to
 * this client. Resolution state remains authoritative on the server; this is
 * solely a player-view projection and never mutates the supplied game state.
 */
export function redactPrivateDeckWindowState(G: GameState, playerID: string | null): GameState {
  const active = G.activeResolution;
  if (!active) return G;
  const isResolver = active.playerId === playerID;
  const hidden = hiddenWindowIds(active, playerID);
  if (
    !hidden.length &&
    (isResolver || (!active.savedBpReferences && !active.completedActionResults))
  )
    return G;

  const redacted = structuredClone(G);
  const view = redacted.activeResolution!;
  redactPrivateResultReferences(view);
  if (!hidden.length) return redacted;
  const privateIds = removeHiddenWindows(view, hidden);
  redactDeckTargets(view, privateIds, isResolver && isFollowUp(active));
  return redacted;
}

type Resolution = NonNullable<GameState['activeResolution']>;

function hiddenWindowIds(active: Resolution, playerID: string | null) {
  return Object.entries(active.deckWindows ?? {})
    .filter(
      ([, window]) =>
        window.visibility === 'look' && (window.viewerId ?? active.playerId) !== playerID,
    )
    .map(([id]) => id);
}

function removeHiddenWindows(view: Resolution, hidden: string[]) {
  const privateIds = new Set(hidden.flatMap((id) => view.deckWindows![id].exposedCardIds));
  for (const id of hidden) delete view.deckWindows?.[id];
  if (view.lastMovedCardId && privateIds.has(view.lastMovedCardId))
    view.lastMovedCardId = undefined;
  view.targetGroups = undefined;

  // Results and history can outlive their window. A later viewer must not
  // receive the previous player's private selection or its derived values.
  view.savedActionResults = undefined;
  view.savedActionResultBps = undefined;
  view.consumedSavedActionResults = undefined;
  view.targetHistory = undefined;
  view.revealedCards = undefined;
  return privateIds;
}

function isFollowUp(active: Resolution) {
  const id = active.activeDeckWindowId;
  return !id || !!active.deckWindows?.[id]?.isComplete;
}

function redactDeckTargets(view: Resolution, privateIds: Set<string>, followUp: boolean) {
  // A completed look can remain attached during a later field target prompt.
  const currentId = view.activeDeckWindowId;
  const current = currentId && view.deckWindows?.[currentId];
  if (!current) view.activeDeckWindowId = undefined;
  if (followUp) {
    filterResolverTargets(view, privateIds);
    return;
  }
  view.targets = undefined;
  view.selectedTargets = undefined;
  view.validTargets = current
    ? view.validTargets?.filter((id) => current.exposedCardIds.includes(id))
    : undefined;
}

function filterResolverTargets(view: Resolution, privateIds: Set<string>) {
  const visible = (id: string) => !privateIds.has(id);
  view.targets = view.targets?.filter(visible);
  view.selectedTargets = view.selectedTargets?.filter(visible);
  view.validTargets = view.validTargets?.filter(visible);
}

function redactPrivateResultReferences(active: NonNullable<GameState['activeResolution']>): void {
  active.completedActionResults = undefined;
  if (!active.savedBpReferences) return;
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
    onEnd: ({ G }: { G: GameState }) => {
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
    },
  };
}

const playerView: NonNullable<Game<GameState>['playerView']> = ({ G, ctx, playerID }) => {
  const view = redactPrivateMovementPaymentState(
    redactPrivateDepartureState(
      redactPrivateDeckWindowState(
        redactPrivateLookRemainders(
          redactHandReservation(
            projectLegacyResolvedEffects(G, playerID, ctx.currentPlayer),
            playerID,
          ),
          playerID,
        ),
        playerID,
      ),
      playerID,
    ),
    playerID,
  );
  return redactPrivateDrawLabels(view, playerID);
};

export function createGame(
  defaults: DeckDefaults,
  options: { localMoves?: boolean } = {},
): Game<GameState> {
  const game: Game<GameState> = {
    name: 'union-arena',
    disableUndo: true,
    plugins: [OpponentRandomPlugin, LegacyKeywordStatePlugin, FlatRaidUndoPlugin],
    playerView,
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
  return options.localMoves ? game : withoutLocalMoves(game);
}
