import { GameState, CardInstance } from '@core-types';
import { ResolutionResult } from '../../../types';
import {
  getLegalSnipeTargetIds,
  getOpponentField,
  getAttacker,
  hasSnipe,
  getDamageValue,
  getDamageReplacementProviders,
} from '../../../queries';
import { getReadyCombatDamagePacket } from '../../damagePacket';

function recalculateLifeToTarget(G: GameState, attacker: CardInstance, attackerId: string): void {
  // Re-read the authoritative effective value after attack triggers and
  // pass the attacker/turn owner so scoped removals resolve correctly.
  const damage = G.combatState.attackDamagePrevented ? 0 : getDamageValue(attacker, G, attackerId);
  G.combatState.lifeToTarget = damage;

  // Re-apply auto-skip: if new lifeToTarget covers all remaining
  // life and auto-skip hasn't already selected them, select all.
  const defField = getOpponentField(G, attackerId);
  if (
    G.combatState.lifeToTarget >= defField.life.length &&
    defField.life.length > 0 &&
    G.combatState.targetedLife.length < defField.life.length
  ) {
    G.combatState.targetedLife = defField.life.map((_, i) => i);
  }
}

function shouldEnterSnipeTargeting(
  G: GameState,
  attacker: CardInstance | null,
): attacker is CardInstance {
  return !!(
    attacker &&
    G.combatState.attackType === 'snipe' &&
    hasSnipe(attacker, G) &&
    G.combatState.snipeTargetIndex === null
  );
}

// eslint-disable-next-line max-lines-per-function, complexity
export function handleLifeTargeting(
  G: GameState,
  triggerPlayerId: string,
): ResolutionResult | void {
  const { attackerId } = G.combatState;
  const attacker = getAttacker(G);

  // Recalculate lifeToTarget: onAttack triggers may have granted
  // damageX or impact keywords after the initial snapshot in
  // resolveStartAttack.
  if (attacker && !G.combatState.lifeTargetingAfterUnblocked) {
    recalculateLifeToTarget(G, attacker, attackerId!);
  }

  const readyPacket = getReadyCombatDamagePacket(G, 'combatLife', G.combatState.targetedPlayer);
  if (readyPacket) {
    G.combatState.lifeDamagePacketCount = readyPacket.currentCount;
    G.combatState.lifeToTarget = readyPacket.currentCount;
  } else if (
    G.combatState.lifeDamagePacketCount === undefined &&
    G.combatState.lifeDamageDeferred === undefined &&
    G.combatState.lifeToTarget >= 2 &&
    getDamageReplacementProviders(G, G.combatState.targetedPlayer, G.combatState.lifeToTarget)
      .length > 0
  ) {
    // Damage replacement is decided after the block declaration, so no life
    // target (or replacement OPT) is exposed before the defender chooses a block.
    G.targetLife = false;
    G.combatState.targetedLife = [];
    G.combatState.lifeDamageDeferred = true;
    G.combatState.phase = 'BLOCK_DECLARATION';
    return;
  }

  if (G.combatState.lifeDamagePacketCount !== undefined) {
    G.combatState.lifeToTarget = G.combatState.lifeDamagePacketCount;
  }

  if (shouldEnterSnipeTargeting(G, attacker)) {
    G.combatState.phase = 'SNIPE_TARGETING';
    const oppField = getOpponentField(G, attackerId!);
    G.combatState.validTargetIds = getLegalSnipeTargetIds(
      G,
      attacker,
      attackerId!,
      oppField.frontLine,
    );
    G.targetLife = false;
    G.targetUnit = true;
    return;
  }

  G.targetLife = true;
  const defenderField = getOpponentField(G, attackerId!);
  // Auto-advance if life targeting is complete or impossible
  if (
    G.combatState.lifeToTarget <= 0 ||
    G.combatState.targetedLife.length >= G.combatState.lifeToTarget ||
    G.combatState.targetedLife.length >= defenderField.life.length
  ) {
    G.targetLife = false;
    if (G.combatState.lifeTargetingAfterUnblocked || G.combatState.battleResult === 'notBlocked') {
      G.combatState.phase = 'DAMAGE_RESOLUTION';
    } else if (
      G.combatState.snipeTargetIndex !== null &&
      G.combatState.snipeTargetIndex !== undefined
    ) {
      G.combatState.phase = 'BATTLE_RESOLUTION';
    } else {
      G.combatState.phase = 'BLOCK_DECLARATION';
    }
    return;
  }
  return { status: 'WAITING_FOR_INPUT', stage: 'combat', playerId: triggerPlayerId };
}
