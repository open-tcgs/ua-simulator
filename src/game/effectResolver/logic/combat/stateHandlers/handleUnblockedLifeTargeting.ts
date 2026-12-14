// Owning-module type imports are required by AGENTS.md; this leaf exceeds the legacy relative-depth rule.
// eslint-disable-next-line no-restricted-imports
import type { GameState } from '../../../../../types/gameState/state';
import { ResolutionResult, ResolverContext } from '../../../types';
import { getAttacker, getDamageReplacementProviders, getDamageValue } from '../../../queries';
import { beginCombatDamagePacket, getReadyCombatDamagePacket } from '../../damagePacket';

function refreshUnblockedDamage(G: GameState, triggerPlayerId: string): void {
  const attacker = getAttacker(G);
  if (!attacker || G.combatState.lifeDamagePacketCount !== undefined) return;
  G.combatState.lifeToTarget = G.combatState.attackDamagePrevented
    ? 0
    : getDamageValue(attacker, G, G.combatState.attackerId ?? triggerPlayerId);
}

/**
 * Starts the replacement decision after unblocked triggers have resolved and
 * before the defender is allowed to select life cards.
 */
export function handleUnblockedLifeTargeting(
  G: GameState,
  triggerPlayerId: string,
  _ctx?: ResolverContext,
): ResolutionResult | void {
  const recipientPlayerId = G.combatState.targetedPlayer;
  refreshUnblockedDamage(G, triggerPlayerId);
  const resolvedCount = G.combatState.lifeToTarget;
  G.combatState.targetedLife = G.combatState.targetedLife.slice(0, resolvedCount);
  if (resolvedCount < 2) {
    G.combatState.lifeTargetingAfterUnblocked = true;
    G.combatState.phase = 'LIFE_TARGETING';
    return;
  }
  if (getDamageReplacementProviders(G, recipientPlayerId, resolvedCount).length === 0) {
    if (
      G.combatState.lifeDamageDeferred === undefined &&
      G.combatState.targetedLife.length >= resolvedCount
    ) {
      G.combatState.phase = 'DAMAGE_RESOLUTION';
      return;
    }
    G.combatState.lifeTargetingAfterUnblocked = true;
    G.combatState.phase = 'LIFE_TARGETING';
    return;
  }

  const ready = getReadyCombatDamagePacket(G, 'combatLife', recipientPlayerId);
  if (!ready) {
    const result = beginCombatDamagePacket(G, 'combatLife', recipientPlayerId, resolvedCount, {
      kind: 'combatLife',
      attackerId: G.combatState.attackerCardId ?? G.combatState.attackerId,
      triggerPlayerId,
      targetIndices: [],
    });
    if (typeof result !== 'number') return result;
    G.combatState.lifeDamagePacketCount = result;
  } else {
    G.combatState.lifeDamagePacketCount = ready.currentCount;
  }

  G.combatState.lifeToTarget = G.combatState.lifeDamagePacketCount ?? resolvedCount;
  G.combatState.lifeTargetingAfterUnblocked = true;
  G.combatState.phase = 'LIFE_TARGETING';
}
