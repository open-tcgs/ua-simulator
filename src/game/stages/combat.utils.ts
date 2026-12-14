import { Ctx } from 'boardgame.io';
import { GameState, Events, INVALID_MOVE } from '../../types';
import { EffectResolver, ResolutionResult } from '../effectResolver';
import { newCombatState } from '../atoms';
import { handleResolutionResult, ResolutionReturnStage } from './ability.utils';
import { getResolverPlayerId } from './resolverOwner';

export function endCombat(G: GameState, ctx: Ctx, events: Events, endCombat: boolean = true) {
  G.combatState = newCombatState();
  G.targetLife = false;
  events.endStage();
  if (!endCombat) {
    return;
  }
  events.setActivePlayers({ currentPlayer: 'combat' });
}

export function getPlayerIds(ctx: Ctx) {
  const [playerOne, playerTwo] = ctx.playOrder;
  return { playerOne, playerTwo };
}

export enum CombatStageNames {
  ResolveTriggers = 'resolveTriggers',
  PickTriggerTarget = 'pickTriggerTarget',
}

export function combatResolveIfNeeded(
  { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
  result: ResolutionResult | { invalid: boolean },
  returnStage: ResolutionReturnStage = 'combat',
): void | typeof INVALID_MOVE {
  if ('invalid' in result && result.invalid) return INVALID_MOVE;

  if (result && typeof result === 'object' && 'status' in result) {
    const res = result as ResolutionResult;
    if (res.status === 'INVALID') return INVALID_MOVE;
    if (res.status === 'COMPLETE' && hasPending(G)) {
      // fall through to trigger check below
    } else {
      handleResolutionResult({ G, events, ctx, result: res, returnStage });
      return;
    }
  }

  return resolveTriggersIfNeeded({ G, ctx, events }, returnStage);
}

function hasPending(G: GameState): boolean {
  return G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0;
}

function resolveTriggersIfNeeded(
  { G, ctx, events }: { G: GameState; ctx: Ctx; events: Events },
  returnStage: ResolutionReturnStage,
): void | typeof INVALID_MOVE {
  if (hasPending(G)) {
    const res = EffectResolver.resolveCombatState(G, { playerId: getResolverPlayerId(G, ctx) });
    if (res.status === 'INVALID') return INVALID_MOVE;
    handleResolutionResult({ G, events, ctx, result: res, returnStage });
  }
}
