import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
// eslint-disable-next-line no-restricted-imports -- Import the owning Zod type without re-exporting it.
import type { FieldLineZone } from '../../../../types/primitives/concepts';
import { getDamageValue, getOpponentField, getPlayerField } from '../../queries';
import { getAttackKeywordRules, hasGrantedKeyword } from '../../queries/cardKeywords';
import { hasTemporaryCannotAttackEffect, isLegalAttacker } from './queries';
import {
  getEffectiveCardName,
  getRecordedCardAliases,
} from '../../queries/getEffectiveCardName';
import { getPlayerAttackCount } from '../../queries/getPlayerAttackCount';

export function getAttackerCard(
  G: GameState,
  playerId: string,
): { attacker: CardInstance; attackerZone: FieldLineZone } | null {
  const { attackerIndex, attackerZone = 'frontLine' } = G.combatState;
  if (attackerIndex === null) return null;
  if (attackerZone !== 'frontLine' && attackerZone !== 'energyLine') return null;

  const field = getPlayerField(G, playerId);
  const attacker = field[attackerZone][attackerIndex];

  if (!attacker || !isLegalAttacker(G, attacker, playerId)) return null;
  if (
    attackerZone === 'energyLine' &&
    !hasGrantedKeyword(attacker, 'attackFromEnergyLine', G, playerId)
  )
    return null;
  if (hasTemporaryCannotAttackEffect(G, attacker, playerId)) return null;

  return { attacker, attackerZone };
}

function initializeCombatState(G: GameState, attacker: CardInstance, playerId: string) {
  G.combatState.attackerId = playerId;
  G.combatState.attackerCardId = attacker.gameCardId;
  // Preserve the declaration snapshot for existing consumers. Block legality uses live rules.
  Object.assign(G.combatState, getAttackKeywordRules(attacker, G, playerId));

  // Damage X is a live combat value: active keyword removal and temporary
  // grants must be applied before the life-targeting shortcut is captured.
  const damage = getDamageValue(attacker, G, playerId);
  G.combatState.lifeToTarget = damage;

  const opponentId = G.playerId === playerId ? G.playerTwoId! : G.playerId!;
  G.combatState.targetedPlayer = opponentId;
}

function incrementAttackCounts(G: GameState, attacker: CardInstance, playerId: string) {
  G.turnHistory.attackCountByPlayer ??= {};
  G.turnHistory.attackCountByPlayer[playerId] = getPlayerAttackCount(G.turnHistory, playerId) + 1;
  G.turnHistory.attackCount[attacker.gameCardId] =
    (G.turnHistory.attackCount[attacker.gameCardId] ?? 0) + 1;
}

function recordAttackDeclaration(
  G: GameState,
  attacker: CardInstance,
  playerId: string,
  attackerZone: FieldLineZone,
): void {
  G.turnHistory.events.push({
    type: 'attackDeclared',
    attackerId: attacker.gameCardId,
    playerId,
    attackerZone,
    cardSnapshot: {
      cardNumber: attacker.cardNumber,
      name: resolveCardDefinition(attacker).name,
      effectiveName: getEffectiveCardName(G, attacker, playerId),
      aliases: getRecordedCardAliases(G, attacker, playerId)?.slice(),
      type: resolveCardDefinition(attacker).type,
    },
  });
}

/**
 * Orchestrates the start of an attack.
 * Commits the declaration and captures the rules for this attack.
 */
export function resolveStartAttack(G: GameState, playerId: string) {
  const attackerInfo = getAttackerCard(G, playerId);
  if (!attackerInfo) return { invalid: true };

  const { attacker, attackerZone } = attackerInfo;
  incrementAttackCounts(G, attacker, playerId);
  initializeCombatState(G, attacker, playerId);
  attacker.restForDuration = 1;
  recordAttackDeclaration(G, attacker, playerId, attackerZone);

  const defenderField = getOpponentField(G, playerId);
  const lifeToTarget = G.combatState.lifeToTarget;

  let skipTargeting = false;
  if (lifeToTarget >= defenderField.life.length && defenderField.life.length > 0) {
    skipTargeting = true;
    G.combatState.targetedLife = defenderField.life.map((_, i) => i);
  }

  return { success: true, skipTargeting, invalid: false };
}
