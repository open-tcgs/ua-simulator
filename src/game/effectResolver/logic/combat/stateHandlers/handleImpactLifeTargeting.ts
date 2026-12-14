import { CardInstance, GameState } from '@core-types';
import { ResolutionResult, ResolverContext } from '../../../types';
import {
  findCardById,
  getAttacker,
  getImpactValue,
  getPlayerField,
  getUnitFromLine,
  hasNullifyImpact,
} from '../../../queries';
import { stageLifeDamage } from '../../../../movement/life';
import { getCombatDamageDealer } from '../../../queries/getFieldCharacterDamageDealer';
import { triggerAbilities } from '../../triggerAbility';
import { filterSuppressedLifeDamageTriggers } from '../lifeDamageTriggers';
import { captureCombatLifeTriggerWindow } from '../lifeTriggerWindow';
import { releaseImpactFollowUp } from '../impactTriggerOrder';
import { getDamageReplacementProviders } from '../../../queries';
import {
  beginCombatDamagePacket,
  completeCombatDamagePacket,
  getReadyCombatDamagePacket,
} from '../../damagePacket';

function getImpactBlocker(G: GameState): CardInstance | undefined {
  const { blockerCardId, blockerIndex, snipeTargetIndex, targetedPlayer } = G.combatState;

  if (blockerCardId) {
    return findCardById(G, blockerCardId) ?? undefined;
  }

  const defenderField = getPlayerField(G, targetedPlayer);

  if (snipeTargetIndex !== null && snipeTargetIndex !== undefined) {
    return getUnitFromLine(snipeTargetIndex, 'frontLine', defenderField);
  }

  if (blockerIndex !== null && blockerIndex !== undefined) {
    return getUnitFromLine(blockerIndex, 'frontLine', defenderField);
  }

  return undefined;
}

// Older in-progress combats may not have captured Impact at the battle win.
function getLiveImpactValue(G: GameState): number {
  const attacker = getAttacker(G);
  const blocker = getImpactBlocker(G);
  const blockerHadNullifyImpact =
    G.combatState.blockerHadNullifyImpact ??
    (G.combatState.blockerHadTemporaryNullifyImpact || (blocker && hasNullifyImpact(blocker, G)));
  return attacker && blocker && !blockerHadNullifyImpact ? getImpactValue(attacker, G) : 0;
}

export function getBattleImpactValue(G: GameState): number {
  return G.combatState.attackDamagePrevented
    ? 0
    : (G.combatState.impactAtBattleWin ?? getLiveImpactValue(G));
}

function recalculateImpactLifeToTarget(G: GameState): void {
  if (G.combatState.impactDamagePacketCount !== undefined) {
    G.combatState.lifeToTarget = G.combatState.impactDamagePacketCount;
    return;
  }
  const impactValue = getBattleImpactValue(G);

  G.combatState.lifeToTarget = impactValue;

  if (impactValue === 0) {
    G.combatState.targetedLife = [];
  } else if (G.combatState.targetedLife.length > impactValue) {
    G.combatState.targetedLife = G.combatState.targetedLife.slice(0, impactValue);
  }
}

/**
 * When Impact must hit every remaining life card there is no real choice, so
 * target all of them instead of waiting on the attacker (mirrors attack start).
 */
function autoTargetForcedImpactLife(G: GameState, defenderLifeCount: number): void {
  const { lifeToTarget, targetedLife } = G.combatState;
  if (defenderLifeCount <= 0 || lifeToTarget <= 0) return;
  if (lifeToTarget < defenderLifeCount || targetedLife.length >= defenderLifeCount) return;
  G.combatState.targetedLife = Array.from({ length: defenderLifeCount }, (_, i) => i);
}

// eslint-disable-next-line complexity
export function handleImpactLifeTargeting(
  G: GameState,
  triggerPlayerId: string,
  ctx?: ResolverContext,
): ResolutionResult | void {
  recalculateImpactLifeToTarget(G);

  const recipientPlayerId = G.combatState.targetedPlayer;
  const readyPacket = getReadyCombatDamagePacket(G, 'impact', recipientPlayerId);
  if (readyPacket) {
    G.combatState.impactDamagePacketCount = readyPacket.currentCount;
    G.combatState.lifeToTarget = readyPacket.currentCount;
  } else if (
    G.combatState.impactDamagePacketCount === undefined &&
    G.combatState.lifeToTarget >= 2 &&
    getDamageReplacementProviders(G, recipientPlayerId, G.combatState.lifeToTarget).length > 0
  ) {
    // Only a new replacement packet invalidates provisional attack targets.
    // Without a replacement, preserve the established Impact targeting path.
    G.combatState.targetedLife = [];
    const result = beginCombatDamagePacket(
      G,
      'impact',
      recipientPlayerId,
      G.combatState.lifeToTarget,
      {
        kind: 'impact',
        attackerId: G.combatState.attackerCardId ?? G.combatState.attackerId,
        triggerPlayerId,
        targetIndices: [],
      },
    );
    if (typeof result !== 'number') return result;
    G.combatState.impactDamagePacketCount = result;
    G.combatState.lifeToTarget = result;
  }

  G.targetLife = true;
  const defenderField = getPlayerField(G, G.combatState.targetedPlayer);
  autoTargetForcedImpactLife(G, defenderField.life.length);
  const impactTargetingDone =
    G.combatState.lifeToTarget <= 0 ||
    G.combatState.targetedLife.length >= G.combatState.lifeToTarget ||
    G.combatState.targetedLife.length >= defenderField.life.length;

  if (impactTargetingDone) return finishImpactLifeTargeting(G, triggerPlayerId, ctx);

  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'combat',
    playerId: G.combatState.attackerId ?? triggerPlayerId,
  };
}

function finishImpactLifeTargeting(
  G: GameState,
  triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  applyImpactDamage(G, triggerPlayerId, ctx);
  releaseImpactFollowUp(G);
  G.targetLife = false;
  G.combatState.phase = 'RESOLVING_LIFE_TRIGGERS';
}

function applyImpactDamage(G: GameState, triggerPlayerId: string, ctx?: ResolverContext): void {
  const impactValue = G.combatState.lifeToTarget;
  if (impactValue <= 0) {
    G.combatState.targetedLife = [];
    return;
  }

  const impactTargets = G.combatState.targetedLife.slice(0, impactValue);
  if (impactTargets.length === 0) return;

  const defenderField = getPlayerField(G, G.combatState.targetedPlayer);
  const revealedCards = stageLifeDamage(
    G,
    defenderField,
    { kind: 'indices', indices: impactTargets },
    G.combatState.targetedPlayer,
    'impact',
    getCombatDamageDealer(G),
  );

  G.combatState.targetedLife = G.combatState.targetedLife.filter(
    (idx) => !impactTargets.includes(idx),
  );
  G.combatState.lifeToTarget = Math.max(0, G.combatState.lifeToTarget - impactTargets.length);

  revealedCards.forEach((revealedCard) => {
    triggerAbilities(
      G,
      'onTrigger',
      {
        playerId: G.combatState.targetedPlayer,
        turnPlayerId: G.combatState.attackerId ?? triggerPlayerId,
        sourceCardId: revealedCard.gameCardId,
        reason: 'battle',
      },
      ctx,
      [filterSuppressedLifeDamageTriggers(G, revealedCard)],
      true,
      { deferLifeTriggerPreValidation: true, capturedLifeSource: true },
    );
  });

  captureCombatLifeTriggerWindow(
    G,
    G.combatState.targetedPlayer,
    revealedCards.map((card) => card.gameCardId),
  );

  G.combatState.lifeToTarget = 0;
  G.combatState.targetedLife = [];
  const packet = getReadyCombatDamagePacket(G, 'impact', G.combatState.targetedPlayer);
  if (packet) {
    completeCombatDamagePacket(G, packet, revealedCards.length);
    G.combatState.impactDamagePacketCount = undefined;
  }
}
