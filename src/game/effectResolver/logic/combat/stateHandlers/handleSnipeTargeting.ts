import { GameState } from '@core-types';
import { ResolutionResult } from '../../../types';
import { getPlayerField } from '../../../queries';
import { getAttacker } from '../../../queries/getAttacker';
import { getLegalSnipeTargetIds } from '../../../queries/snipeTargetRestrictions';

export function handleSnipeTargeting(
  G: GameState,
  triggerPlayerId: string,
): ResolutionResult | void {
  G.targetUnit = true;
  if (G.combatState.snipeTargetIndex !== null && G.combatState.snipeTargetIndex !== undefined) {
    return finalizeSnipeTargeting(G, triggerPlayerId);
  }
  const attacker = getAttacker(G);
  const { attackerId, targetedPlayer } = G.combatState;
  if (attacker && attackerId) {
    // On-attack effects may have changed BP or the hand available for a tax after the initial offer.
    const targets = getLegalSnipeTargetIds(
      G,
      attacker,
      attackerId,
      getPlayerField(G, targetedPlayer).frontLine,
    );
    G.combatState.validTargetIds = targets;
    if (targets.length === 0) {
      G.targetUnit = false;
      G.combatState.attackType = 'life';
      G.combatState.phase = 'LIFE_TARGETING';
      return;
    }
  }
  return { status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: triggerPlayerId };
}

function finalizeSnipeTargeting(G: GameState, triggerPlayerId: string): ResolutionResult | void {
  const { attackerId, attackerIndex, snipeTargetIndex, targetedPlayer } = G.combatState;
  if (attackerId === null || attackerId === undefined) {
    return { status: 'COMPLETE', playerId: triggerPlayerId };
  }
  G.targetUnit = false;

  if (attackerIndex === null || attackerIndex === undefined) {
    return { status: 'COMPLETE', playerId: triggerPlayerId };
  }

  if (G.combatState.snipeTargetCardId === undefined && snipeTargetIndex !== null) {
    const target = getPlayerField(G, targetedPlayer).frontLine[snipeTargetIndex];
    if (target) {
      G.combatState.snipeTargetCardId = target.gameCardId;
      G.combatState.blockerCardId = target.gameCardId;
    }
  }

  // Snipe only carries life damage through Impact. Normal attack damage does not
  // continue to life after choosing a unit target.
  G.combatState.lifeToTarget = 0;
  G.combatState.targetedLife = [];
  G.combatState.phase = 'RESOLVING_ATTACK_UNBLOCKED_TRIGGERS';
}
