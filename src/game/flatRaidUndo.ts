import { resolveCardDefinition } from './selectors/cardDefinitionResolver';
import type { Ctx, Plugin } from 'boardgame.io';
import { current, isDraft, produce } from 'immer';
import type { GameState } from '../types/gameState/state';
import { isPrintedRaidCard } from '@engine/utils';
import { getPlayerField } from './effectResolver/queries/getPlayerField';

export const FLAT_RAID_UNDO_PLUGIN = 'flatRaidUndo';

export type FlatRaidUndoOffer = { playerId: string; cardId: string };

type Checkpoint = FlatRaidUndoOffer & { turn: number; before: GameState };
type UndoData = { checkpoint?: Checkpoint };
type Line = 'frontLine' | 'energyLine';
type PlayCandidate = FlatRaidUndoOffer & { line: Line; before: GameState };

export type FlatRaidUndoApi = {
  watchPlay: (playerId: string, cardId: string, line: Line) => void;
  resumePlay: (
    G: GameState,
    playerId: string,
    cardId: string,
    line: Line,
    play: (state: GameState) => void,
  ) => void;
  restore: (playerId: string, cardId: string) => GameState | undefined;
  getCheckpoint: (G: GameState, ctx: Ctx) => Checkpoint | undefined;
  hasCandidate: () => boolean;
};

function hasResolutionWork(G: GameState) {
  return (
    G.pendingPlayCard ||
    G.pendingPrePlayEvent ||
    G.activeResolution ||
    G.postResolutionAction ||
    G.pendingGameEnd ||
    G.pendingAbilities.length > 0 ||
    G.triggerBuffer.length > 0
  );
}

function isSettledMain(G: GameState, ctx: Ctx, playerId: string) {
  return (
    ctx.phase === 'play' &&
    ctx.gameover === undefined &&
    ctx.currentPlayer === playerId &&
    G.stage === 'main' &&
    !hasResolutionWork(G)
  );
}

function isOpenMain(G: GameState, ctx: Ctx, playerId: string) {
  return ctx.activePlayers?.[playerId] === 'main' && isSettledMain(G, ctx, playerId);
}

function isFlatRaidCandidate(G: GameState, playerId: string, cardId: string) {
  const field = getPlayerField(G, playerId);
  const card =
    field.hand.find((item) => item.gameCardId === cardId) ??
    field.removal.find((item) => item.gameCardId === cardId);
  return card != null && resolveCardDefinition(card).type === 'character' && isPrintedRaidCard(resolveCardDefinition(card));
}

function hiddenZonesUnchanged(before: GameState, after: GameState, offer: FlatRaidUndoOffer) {
  if (
    before.publicRevealBatchSequence !== after.publicRevealBatchSequence ||
    after.publicReveals.length > 0 ||
    after.lastPublicReveal ||
    before.lifeTriggerWindowSequence !== after.lifeTriggerWindowSequence
  ) {
    return false;
  }

  return ['0', '1'].every((playerId) => {
    const previous = getPlayerField(before, playerId);
    const current = getPlayerField(after, playerId);
    const expectedHand =
      playerId === offer.playerId
        ? previous.hand.filter((card) => card.gameCardId !== offer.cardId)
        : previous.hand;
    return (
      previous.deck === current.deck &&
      previous.life === current.life &&
      expectedHand.length === current.hand.length &&
      expectedHand.every((card, index) => card === current.hand[index])
    );
  });
}

export const FlatRaidUndoPlugin: Plugin<FlatRaidUndoApi, UndoData, GameState> = {
  name: FLAT_RAID_UNDO_PLUGIN,
  api: ({ G: before, ctx, data, playerID }) => {
    let candidate: PlayCandidate | undefined;
    return {
      hasCandidate: () => !!candidate,
      watchPlay: (playerId, cardId, line) => {
        if (playerID !== playerId || !isOpenMain(before, ctx, playerId)) return;
        if (isFlatRaidCandidate(before, playerId, cardId)) {
          candidate = { playerId, cardId, line, before };
        }
      },
      resumePlay: (G, playerId, cardId, line, play) => {
        // Stage events apply after the move, so ctx can still describe the prompt that just closed.
        if (
          !isDraft(G) ||
          !isSettledMain(G, ctx, playerId) ||
          !isFlatRaidCandidate(G, playerId, cardId)
        ) {
          play(G);
          return;
        }
        const afterChoices = current(G);
        candidate = { playerId, cardId, line, before: afterChoices };
        // Run the play from this snapshot so untouched hidden zones retain their identity.
        Object.assign(G, produce(afterChoices, play));
      },
      restore: (playerId, cardId) => {
        const checkpoint = data.checkpoint;
        if (
          playerID === playerId &&
          checkpoint?.playerId === playerId &&
          checkpoint.cardId === cardId &&
          checkpoint.turn === ctx.turn &&
          isOpenMain(before, ctx, playerId)
        ) {
          return checkpoint.before;
        }
        return undefined;
      },
      getCheckpoint: (G, nextCtx) => {
        if (!candidate) return undefined;
        const { playerId, cardId, line, before: beforePlay } = candidate;
        if (nextCtx.turn !== ctx.turn || !isOpenMain(G, nextCtx, playerId)) return undefined;

        const card = getPlayerField(G, playerId)[line].find((item) => item.gameCardId === cardId);
        if (!card || card.isRaided || !hiddenZonesUnchanged(beforePlay, G, candidate))
          return undefined;

        return { playerId, cardId, turn: ctx.turn, before: beforePlay };
      },
    };
  },
  noClient: ({ api }) => api.hasCandidate(),
  // Flushing any other accepted action clears the checkpoint. Keep it out of the player view.
  flush: ({ G, ctx, api }) => {
    const checkpoint = api?.getCheckpoint(G, ctx);
    return checkpoint ? { checkpoint } : {};
  },
  playerView: ({ data, playerID }) => {
    const checkpoint = data.checkpoint;
    // The local hotseat client has no assigned player ID.
    if (!checkpoint || (playerID != null && playerID !== checkpoint.playerId)) return {};
    return { playerId: checkpoint.playerId, cardId: checkpoint.cardId } satisfies FlatRaidUndoOffer;
  },
};
