import { GameState } from '@core-types';
import { ResolutionResult } from '../../../types';
import { resolveStartAttack, getAttackerCard } from '../resolveStartAttack';
import { resolveCombatTriggers } from '../resolveCombatTriggers';
import { newCombatState } from '../utils';
import { triggerAbilities } from '../../triggerAbility';

function completeCombat(G: GameState, triggerPlayerId: string): ResolutionResult {
  G.combatState = newCombatState();
  return { status: 'COMPLETE', playerId: triggerPlayerId };
}

function resolveBufferedCombatTriggers(
  G: GameState,
  triggerPlayerId: string,
): ResolutionResult | void {
  if (G.triggerBuffer.length === 0 && G.pendingAbilities.length === 0) {
    return;
  }

  const triggerResult = resolveCombatTriggers(G, triggerPlayerId);
  if (triggerResult.status === 'WAITING_FOR_INPUT') {
    return triggerResult;
  }
}

function dispatchOnCombatBegin(G: GameState, triggerPlayerId: string): ResolutionResult | void {
  if (G.combatState.phase !== 'ATTACK_DECLARATION') {
    return;
  }

  triggerAbilities(G, 'onCombatBegin', { playerId: triggerPlayerId }, undefined, [], true);

  G.combatState.phase = 'RESOLVING_COMBAT_BEGIN_TRIGGERS';
  return resolveBufferedCombatTriggers(G, triggerPlayerId);
}

export function handleAttackDeclaration(
  G: GameState,
  triggerPlayerId: string,
): ResolutionResult | void {
  const attackerInfo = getAttackerCard(G, triggerPlayerId);
  if (!attackerInfo) {
    return completeCombat(G, triggerPlayerId);
  }

  const combatBeginResult = dispatchOnCombatBegin(G, triggerPlayerId);
  if (combatBeginResult) {
    return combatBeginResult;
  }

  const res = resolveStartAttack(G, triggerPlayerId);
  if ('invalid' in res && res.invalid) {
    return completeCombat(G, triggerPlayerId);
  }

  const attackTriggerResult = resolveBufferedCombatTriggers(G, triggerPlayerId);
  if (attackTriggerResult) {
    return attackTriggerResult;
  }

  G.combatState.phase = 'RESOLVING_ATTACK_TRIGGERS';
}
