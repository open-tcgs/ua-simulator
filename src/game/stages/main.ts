import { beginMainForAction } from '../moves/mainEntry';
import { Events, GameState } from '../../types';
import { Ctx, StageConfig } from 'boardgame.io';
import { moves as raidMoves, RaidCardArgs } from '../moves/raid';
import { executeAndResolve } from './ability.utils';
import { moves, swapWithStep } from '../moves/main';
import { sharedMoves } from './sharedMoves';
import { INVALID_MOVE } from 'boardgame.io/core';
import type { FlatRaidUndoApi } from '../flatRaidUndo';

type PlayContext = { G: GameState; ctx: Ctx; events: Events; flatRaidUndo?: FlatRaidUndoApi };

function playToLine(
  context: PlayContext,
  playerId: string,
  cardId: string,
  line: 'energyLine' | 'frontLine',
) {
  context.flatRaidUndo?.watchPlay(playerId, cardId, line);
  return executeAndResolve(
    context,
    () => moves.playToLine(context.G, playerId, cardId, line),
    'main',
  );
}

function isInterruptedByInteractiveStage(G: GameState) {
  return (
    G.stage === 'resolveAbilities' ||
    G.stage === 'pickAbilityTarget' ||
    G.stage === 'pickRaidTarget' ||
    G.stage === 'pickAbilityChoice' ||
    G.stage === 'pickFieldReplacement' ||
    G.stage === 'pickMoveReplacement' ||
    G.stage === 'chooseScalar' ||
    G.stage === 'drawChoice' ||
    G.stage === 'orderDeckCards' ||
    G.stage === 'orderTriggers'
  );
}

export const mainStage: StageConfig<GameState> = {
  next: 'end',
  moves: {
    ...sharedMoves,
    playToLine,

    undoFlatRaidPlay: {
      client: false,
      noLimit: true,
      move: ({ playerID, flatRaidUndo }, cardId: string) =>
        (flatRaidUndo as FlatRaidUndoApi | undefined)?.restore(playerID, cardId) ?? INVALID_MOVE,
    },

    moveToFrontLine: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      cardId: string,
      playerId: string,
    ) => {
      if (playerId !== ctx.currentPlayer) return INVALID_MOVE;
      return executeAndResolve(
        { G, ctx, events },
        () => moves.moveBetweenLines(G, playerId, cardId, 'frontLine'),
        'main',
      );
    },

    moveToEnergyLine: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      cardId: string,
      playerId: string,
      swapPartnerId?: string,
    ) => {
      if (playerId !== ctx.currentPlayer) return INVALID_MOVE;
      return executeAndResolve(
        { G, ctx, events },
        () =>
          swapPartnerId === undefined
            ? moves.moveBetweenLines(G, playerId, cardId, 'energyLine')
            : swapWithStep(G, playerId, cardId, swapPartnerId),
        'main',
      );
    },

    playToEnergy: (context: PlayContext, playerId: string, gameCardId: string) =>
      playToLine(context, playerId, gameCardId, 'energyLine'),

    playToFrontLine: (context: PlayContext, playerId: string, gameCardId: string) =>
      playToLine(context, playerId, gameCardId, 'frontLine'),

    moveBetweenLinesBatch: (
      { G, ctx, events, playerID }: { G: GameState; ctx: Ctx; events: Events; playerID: string },
      cardIds: string[],
    ) => {
      if (playerID !== ctx.currentPlayer) return INVALID_MOVE;
      return executeAndResolve(
        { G, ctx, events },
        () => moves.moveBetweenLinesBatch(G, playerID, cardIds),
        'main',
      );
    },

    enterMain: ({
      G,
      ctx,
      events,
      playerID,
    }: {
      G: GameState;
      ctx: Ctx;
      events: Events;
      playerID: string;
    }) => {
      if (
        playerID !== ctx.currentPlayer ||
        (G.turnPhase !== 'draw' && G.turnPhase !== 'movement')
      ) {
        return INVALID_MOVE;
      }
      return executeAndResolve(
        { G, ctx, events },
        () => ({
          pendingAbilities: beginMainForAction(G, playerID),
        }),
        'main',
      );
    },

    endMain: ({ G, ctx, events }: { G: GameState; ctx: Ctx; events: Events }) => {
      executeAndResolve({ G, ctx, events }, () => moves.endMain(G, ctx.currentPlayer), 'combat');
      if (isInterruptedByInteractiveStage(G)) return;
      events.setStage('combat');
    },

    playToRaid: ({ G }: { G: GameState }, cardId: string) => {
      moves.playToRaid(G, cardId);
    },

    cancelRaid: ({ G }: { G: GameState }) => {
      raidMoves.cancelRaid(G);
    },

    raidCard: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      args: RaidCardArgs,
    ) => {
      return executeAndResolve(
        { G, ctx, events },
        () => raidMoves.raidCard(G, ctx.currentPlayer, args),
        'main',
      );
    },

    activateMainAbility: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      cardId: string,
      playerId: string,
      abilityId?: string,
    ) => {
      return executeAndResolve(
        { G, ctx, events },
        () => moves.activateMainAbility(G, playerId, cardId, abilityId),
        'main',
      );
    },

    attack: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      attackerIndex: number,
      _playerId?: string,
      zone?: 'frontLine' | 'energyLine',
    ) => {
      const invalid = executeAndResolve(
        { G, ctx, events },
        () => moves.attack(G, attackerIndex, ctx.currentPlayer, ctx.playOrder, zone),
        'combat',
      );
      if (invalid === INVALID_MOVE) return INVALID_MOVE;
      if (isInterruptedByInteractiveStage(G)) return;

      events.setStage('combat');

      // skipTargeting is true when targetedLife was pre-filled by resolveStartAttack
      if (G.combatState && G.combatState.phase === 'BLOCK_DECLARATION') {
        events.setActivePlayers({ others: 'block', moveLimit: 1 });
      }
    },

    snipeAttack: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      attackerIndex: number,
      _playerId?: string,
      zone?: 'frontLine' | 'energyLine',
    ) => {
      const invalid = executeAndResolve(
        { G, ctx, events },
        () => moves.snipeAttack(G, attackerIndex, ctx.currentPlayer, ctx.playOrder, zone),
        'combat',
      );
      if (invalid === INVALID_MOVE) return INVALID_MOVE;
      if (isInterruptedByInteractiveStage(G)) return;

      events.setStage('combat');
    },
  },
};
