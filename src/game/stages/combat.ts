import { GameState, INVALID_MOVE, Events } from '../../types';
import { Ctx, StageConfig } from 'boardgame.io';
import { ResolutionResult } from '../effectResolver';
import { combatResolveIfNeeded } from './combat.utils';
import { sharedMoves } from './sharedMoves';
import { moves } from '../moves/combat';

type CombatMoveContext = {
  G: GameState;
  ctx: Ctx;
  events: Events;
};

export const blockStage: StageConfig<GameState> = {
  moves: {
    ...sharedMoves,
    declareBlock: (
      { G, ctx, events, playerID }: CombatMoveContext & { playerID: string },
      blockerIndex: number,
    ) => {
      const result = moves.declareBlock(G, blockerIndex, playerID);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      // Pass the result (which uses attackerId internally) to the resolve helper
      return combatResolveIfNeeded({ G, ctx, events }, result as ResolutionResult);
    },

    skipBlock: ({ G, ctx, events, playerID }: CombatMoveContext & { playerID: string }) => {
      const result = moves.skipBlock(G, playerID);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result as ResolutionResult);
    },
  },
};

export const combatStage: StageConfig<GameState> = {
  next: 'end',
  moves: {
    ...sharedMoves,
    startAttack: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      attackerIndex: number,
      _playerId?: string,
      zone?: 'frontLine' | 'energyLine',
    ) => {
      const result = moves.startAttack(G, attackerIndex, ctx.currentPlayer, zone);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result);
    },

    startSnipeAttack: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      attackerIndex: number,
      _playerId?: string,
      zone?: 'frontLine' | 'energyLine',
    ) => {
      const result = moves.startSnipeAttack(G, attackerIndex, ctx.currentPlayer, zone);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result);
    },

    selectSnipeTarget: (
      { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
      targetUnitIndex: number,
    ) => {
      const result = moves.selectSnipeTarget(G, targetUnitIndex, ctx.currentPlayer);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result);
    },

    targetLife: ({ G, events, ctx }: CombatMoveContext, lifeIndex: number) => {
      const result = moves.targetLife(G, lifeIndex, ctx.currentPlayer);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result);
    },

    endCombat: ({ G, events, ctx }: { G: GameState; events: Events; ctx: Ctx }) => {
      const result = moves.endCombat(G, ctx.currentPlayer);
      if ('invalid' in result && result.invalid) return INVALID_MOVE;
      return combatResolveIfNeeded({ G, ctx, events }, result as ResolutionResult, 'end');
    },
  },
};
