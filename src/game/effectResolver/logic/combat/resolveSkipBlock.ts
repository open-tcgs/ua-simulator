import { CardInstance, Field, GameState } from '@core-types';
import { ResolverContext } from '../../types';
import { getOpponentField, getAttacker } from '../../queries';
import { triggerAbilities } from '../triggerAbility';
import { applyDoubleAttack } from '../../../atoms';
import { stageLifeDamage } from '../../../movement/life';
import { getCombatDamageDealer } from '../../queries/getFieldCharacterDamageDealer';
import { hasPendingTriggers, getOpponentId } from './utils';
import { filterSuppressedLifeDamageTriggers } from './lifeDamageTriggers';
import { captureCombatLifeTriggerWindow } from './lifeTriggerWindow';
import { completeCombatDamagePacket, getReadyCombatDamagePacket } from '../damagePacket';

/**
 * Orchestrates the resolution of an attack when blocking is skipped.
 * Extracted from combatOrchestration.ts.
 */
export function resolveSkipBlock(
  G: GameState,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
) {
  if (!G.combatState) return { invalid: true };
  const defenderField = getOpponentField(G, currentPlayer);

  handleLifeDamage(G, defenderField, currentPlayer, playOrder, ctx);

  const attacker = getAttacker(G);
  if (attacker) {
    applyDoubleAttack(G, attacker);

    G.turnHistory.events.push({
      type: 'battleResolved',
      result: 'notBlocked',
      attackerId: attacker.gameCardId,
      playerId: currentPlayer,
    });
  }

  G.combatState.battleResult = 'notBlocked';

  const abilitiesTriggered = hasPendingTriggers(G);

  return { success: true, abilitiesTriggered };
}

function triggerLifeRevealedAbilities(
  G: GameState,
  revealed: CardInstance[],
  defId: string,
  currentPlayer: string,
  ctx?: ResolverContext,
) {
  revealed.forEach((c) => {
    triggerAbilities(
      G,
      'onTrigger',
      {
        playerId: defId,
        turnPlayerId: currentPlayer,
        sourceCardId: c.gameCardId,
        reason: 'battle',
      },
      ctx,
      [filterSuppressedLifeDamageTriggers(G, c)],
      true,
      { deferLifeTriggerPreValidation: true, capturedLifeSource: true },
    );
  });
}

function handleLifeDamage(
  G: GameState,
  field: Field,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
) {
  const defId = getOpponentId(currentPlayer, playOrder as [string, string]);
  const packet = getReadyCombatDamagePacket(G, 'combatLife', defId);
  if (packet) {
    G.combatState!.lifeToTarget = packet.currentCount;
  }
  const revealed = stageLifeDamage(
    G,
    field,
    { kind: 'indices', indices: G.combatState!.targetedLife },
    defId,
    'attack',
    getCombatDamageDealer(G),
  );
  G.combatState!.lifeToTarget = Math.max(
    0,
    G.combatState!.lifeToTarget - G.combatState!.targetedLife.length,
  );
  G.combatState!.targetedLife = [];

  triggerLifeRevealedAbilities(G, revealed, defId, currentPlayer, ctx);

  captureCombatLifeTriggerWindow(
    G,
    defId,
    revealed.map((card) => card.gameCardId),
  );

  if (packet) {
    completeCombatDamagePacket(G, packet, revealed.length);
    G.combatState!.lifeDamagePacketCount = undefined;
  }
  G.combatState!.lifeTargetingAfterUnblocked = undefined;
}
