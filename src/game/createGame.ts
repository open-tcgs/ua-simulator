import { registryGameMethod, withRegistryMoves } from './movement/registryGameMethod';
import { withoutRegistryProjection } from './movement/cardRegistryTransition';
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
  if (!active || active.playerId === playerID) return G;

  const privateWindowIds = Object.entries(active.deckWindows ?? {})
    .filter(
      ([, window]) =>
        // A private look belongs to the player resolving the effect. deckOwnerId
        // may be the opposing deck, so it is not the authorization boundary.
        window.visibility === 'look',
    )
    .map(([lookId]) => lookId);
  if (!privateWindowIds.length && !active.savedBpReferences && !active.completedActionResults)
    return G;

  const redacted = structuredClone(G);
  const redactedActive = redacted.activeResolution!;
  redactPrivateResultReferences(redactedActive);
  if (privateWindowIds.length === 0) return redacted;
  for (const lookId of privateWindowIds) {
    delete redactedActive.deckWindows?.[lookId];
  }

  // These fields may contain a looked-card ID, a selected destination, or a
  // reference to a redacted window. They are only needed by the resolving
  // player and must not be serialized to an opponent or spectator.
  redactedActive.activeDeckWindowId = undefined;
  redactedActive.savedActionResults = undefined;
  redactedActive.consumedSavedActionResults = undefined;
  redactedActive.targets = undefined;
  redactedActive.selectedTargets = undefined;
  redactedActive.validTargets = undefined;
  redactedActive.targetHistory = undefined;
  redactedActive.revealedCards = undefined;

  return redacted;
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

const playerView: NonNullable<Game<GameState>['playerView']> = ({ G, ctx, playerID }) => {
  const view = redactPrivateMovementPaymentState(
    redactPrivateDepartureState(
      redactPrivateDeckWindowState(
        redactPrivateLookRemainders(
          redactHandReservation(
            projectLegacyResolvedEffects(withoutRegistryProjection(G), playerID, ctx.currentPlayer),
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
  const registryGame = withRegistryMoves(game);
  return options.localMoves ? registryGame : withoutLocalMoves(registryGame);
}
