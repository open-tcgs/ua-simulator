import { CombatResolutionPhase, GameState } from '@core-types';
import { ResolverContext, ResolutionResult, TriggerContext } from '../../types';
import { resolveCombatTriggers } from './resolveCombatTriggers';
import { getAttacker } from '../../queries/getAttacker';
import { hasCombatLifeTriggerWork } from './lifeTriggerWindow';
import { handleResolvingBlockWinTriggers } from './stateHandlers/handleResolvingBlockWinTriggers';
import {
  handleAttackDeclaration,
  handleResolvingAttackTriggers,
  handleLifeTargeting,
  handleUnblockedLifeTargeting,
  handleSnipeTargeting,
  handleBlockDeclaration,
  handleResolvingBlockTriggers,
  handleResolvingAttackBlockedTriggers,
  handleResolvingAttackUnblockedTriggers,
  handleImpactLifeTargeting,
  handleBattleResolution,
  handleResolvingAttackWinTriggers,
  handleDamageResolution,
  handleResolvingLifeTriggers,
  handleResolvingEndTriggers,
  handleCombatEnd,
} from './stateHandlers';

const COMBAT_PHASE_HANDLERS: Record<
  CombatResolutionPhase,
  (G: GameState, triggerPlayerId: string, ctx?: ResolverContext) => ResolutionResult | void
> = {
  ATTACK_DECLARATION: handleAttackDeclaration,
  RESOLVING_COMBAT_BEGIN_TRIGGERS: handleAttackDeclaration,
  RESOLVING_ATTACK_TRIGGERS: handleResolvingAttackTriggers,
  LIFE_TARGETING: handleLifeTargeting,
  UNBLOCKED_LIFE_TARGETING: handleUnblockedLifeTargeting,
  SNIPE_TARGETING: handleSnipeTargeting,
  BLOCK_DECLARATION: handleBlockDeclaration,
  // A single declaration triggers both players. Collect both sets before
  // resolving either, so the turn player's effects take priority (Q2463).
  RESOLVING_BLOCK_TRIGGERS: (G, playerId, ctx) => {
    handleResolvingBlockTriggers(G, playerId, ctx);
    handleResolvingAttackBlockedTriggers(G, playerId, ctx);
  },
  RESOLVING_ATTACK_BLOCKED_TRIGGERS: handleResolvingAttackBlockedTriggers,
  RESOLVING_ATTACK_UNBLOCKED_TRIGGERS: handleResolvingAttackUnblockedTriggers,
  BATTLE_RESOLUTION: handleBattleResolution,
  RESOLVING_ATTACK_WIN_TRIGGERS: handleResolvingAttackWinTriggers,
  RESOLVING_BLOCK_WIN_TRIGGERS: handleResolvingBlockWinTriggers,
  IMPACT_LIFE_TARGETING: handleImpactLifeTargeting,
  DAMAGE_RESOLUTION: handleDamageResolution,
  RESOLVING_LIFE_TRIGGERS: handleResolvingLifeTriggers,
  RESOLVING_END_TRIGGERS: handleResolvingEndTriggers,
  COMBAT_END: handleCombatEnd,
};

function hasPendingCombatWork(G: GameState): boolean {
  return G.triggerBuffer.length > 0 || G.pendingAbilities.length > 0 || hasCombatLifeTriggerWork(G);
}

function combatTriggerPriority(G: GameState, fallback: string): string {
  if (
    G.triggerBuffer.some(
      ({ ability }) => ability.timing === 'onAttackBlocked' || ability.timing === 'onBattleWin',
    )
  ) {
    return G.combatState.attackerId ?? fallback;
  }
  return fallback;
}

function shouldReturnImmediately(result: ResolutionResult): boolean {
  return result.status === 'WAITING_FOR_INPUT' || result.status === 'INVALID';
}

function shouldEndAttackBeforeTargeting(G: GameState): boolean {
  const phase = G.combatState.phase;
  return (phase === 'LIFE_TARGETING' || phase === 'SNIPE_TARGETING') && !getAttacker(G);
}

export function resolveCombatState(
  G: GameState,
  triggerContext: TriggerContext,
  ctx?: ResolverContext,
): ResolutionResult {
  const triggerPlayerId = triggerContext.playerId;

  while (true) {
    // Interrupt check: if there are pending abilities or triggers, try to resolve them.
    if (hasPendingCombatWork(G)) {
      const res = resolveCombatTriggers(G, combatTriggerPriority(G, triggerPlayerId));
      if (shouldReturnImmediately(res)) {
        return res;
      }
      // If resolved or complete, continue the FSM loop
    }

    const phase = G.combatState.phase;

    // Attack triggers can move the attacker away while input is suspended.
    // Finish that attack before asking for a life or Snipe target, even if the
    // same card has since entered the field again as a new character.
    if (shouldEndAttackBeforeTargeting(G)) {
      G.targetLife = false;
      G.targetUnit = false;
      G.combatState.phase = 'COMBAT_END';
      continue;
    }

    if (!phase || !COMBAT_PHASE_HANDLERS[phase]) {
      G.combatState.phase = 'ATTACK_DECLARATION';
      continue;
    }

    const result = COMBAT_PHASE_HANDLERS[phase](G, triggerPlayerId, ctx);
    if (result) {
      if (shouldReturnImmediately(result)) {
        return result;
      }

      if (hasPendingCombatWork(G)) {
        continue;
      }

      return result;
    }
  }
}
