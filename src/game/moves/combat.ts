import { GameState } from '@core-types';
import { beginSnipeTax, commitSnipeTarget } from '../effectResolver/logic/combat/snipeTax';
import { newCombatState } from '../atoms';
import {
  getOpponentField,
  getPlayerField,
  EffectResolver,
  isLegalBlocker,
  canSkipBlock,
  getRequiredBlockerIdsForCurrentAttack,
  isLegalSnipeTarget,
} from '../effectResolver';
import { beginAttackPhaseEnd } from './attackPhaseEnd';
import {
  hasAbleMustAttackIfAbleAttacker,
  hasRequiredAttacker,
  hasCannotAttackEffect,
  hasTemporaryCannotAttackEffect,
} from '../effectResolver/logic/combat/queries';
import {
  canDeclareSnipe,
  hasGrantedKeyword,
  hasMustAttackIfAble,
} from '../effectResolver/queries/cardKeywords';
import { getAttacker } from '../effectResolver/queries/getAttacker';
import { FieldZone } from '@core-types';
import { isResting } from '../selectors/cardRuntime';

export const moves = {
  startAttack: (
    G: GameState,
    attackerIndex: number,
    currentPlayer: string,
    zone: FieldZone = 'frontLine',
    attackType: 'life' | 'snipe' = 'life',
  ) => {
    const playerField = getPlayerField(G, currentPlayer);
    const attacker = playerField?.[zone]?.[attackerIndex];
    if (!canStartAttack(G, attacker, currentPlayer, zone)) {
      return { invalid: true };
    }
    if (attackType === 'snipe' && !canStartSnipeAttack(G, attacker, currentPlayer, zone)) {
      return { invalid: true };
    }

    G.combatState = {
      ...newCombatState(),
      attackerIndex,
      attackerId: currentPlayer,
      attackerZone: zone,
      attackerCardId: attacker?.gameCardId,
      attackType,
      phase: 'ATTACK_DECLARATION',
    };
    return EffectResolver.resolveCombatState(G, { playerId: currentPlayer });
  },

  startSnipeAttack: (
    G: GameState,
    attackerIndex: number,
    currentPlayer: string,
    zone: FieldZone = 'frontLine',
  ) => {
    return moves.startAttack(G, attackerIndex, currentPlayer, zone, 'snipe');
  },

  declareBlock: (G: GameState, blockerIndex: number, currentPlayer: string) => {
    if (!G.combatState) {
      return { invalid: true };
    }
    const defenderField = getPlayerField(G, currentPlayer);
    const blocker = defenderField.frontLine[blockerIndex];

    if (
      !blocker ||
      isResting(blocker) ||
      !isLegalBlocker(G, blocker, currentPlayer, G.combatState)
    ) {
      return { invalid: true };
    }

    const requiredBlockerIds = getRequiredBlockerIdsForCurrentAttack(G, currentPlayer);
    if (
      requiredBlockerIds.length > 0 &&
      (!blocker || !requiredBlockerIds.includes(blocker.gameCardId))
    ) {
      return { invalid: true };
    }

    G.combatState.blockerIndex = blockerIndex;
    G.combatState.phase = 'BLOCK_DECLARATION';
    return EffectResolver.resolveCombatState(G, { playerId: currentPlayer });
  },

  skipBlock: (G: GameState, currentPlayer: string) => {
    if (!G.combatState) return { invalid: true };
    if (!canSkipBlock(G, currentPlayer)) return { invalid: true };
    G.combatState.phase = 'RESOLVING_ATTACK_UNBLOCKED_TRIGGERS';
    return EffectResolver.resolveCombatState(G, { playerId: currentPlayer });
  },

  selectSnipeTarget: (G: GameState, targetUnitIndex: number, currentPlayer: string) => {
    if (
      G.combatState?.phase !== 'SNIPE_TARGETING' ||
      G.combatState.attackerId !== currentPlayer ||
      G.activeResolution ||
      G.combatState.snipeTargetIndex != null
    )
      return { invalid: true };

    const defenderField = getOpponentField(G, currentPlayer);
    const targetUnit = defenderField.frontLine[targetUnitIndex];

    if (!targetUnit) return { invalid: true };

    const attacker = getAttacker(G);

    if (!attacker) return { invalid: true };

    if (!isLegalSnipeTarget(G, targetUnit, attacker, currentPlayer)) {
      return { invalid: true };
    }

    const payment = beginSnipeTax(G, attacker, targetUnit, currentPlayer);
    if (payment) return payment;
    commitSnipeTarget(G, targetUnitIndex, targetUnit.gameCardId);
    return EffectResolver.resolveCombatState(G, { playerId: currentPlayer });
  },

  targetLife: (G: GameState, lifeIndex: number, currentPlayer: string) => {
    if (!G.combatState) return { invalid: true };

    G.combatState.targetedLife.push(lifeIndex);
    return EffectResolver.resolveCombatState(G, { playerId: currentPlayer });
  },

  endCombat: (G: GameState, currentPlayer: string) => {
    if (hasAbleMustAttackIfAbleAttacker(G, currentPlayer)) {
      return { invalid: true };
    }

    beginAttackPhaseEnd(G, currentPlayer);
    return { status: 'COMPLETE', playerId: currentPlayer };
  },
};

/**
 * Shared legality predicate for both the public combat move and engine-side
 * action enumeration. Keep this at the move boundary because it reflects the
 * exact move contract, including energy-line attack requirements.
 */
export function canStartAttack(
  G: GameState,
  attacker: ReturnType<typeof getPlayerField>['frontLine'][number] | undefined,
  currentPlayer: string,
  zone: FieldZone,
): boolean {
  const { attackerCardId, phase } = G.combatState;
  // The declaration phase also represents idle combat before a card is declared.
  if (attackerCardId !== undefined || (phase !== undefined && phase !== 'ATTACK_DECLARATION')) {
    return false;
  }
  if (!attacker || hasCannotAttackEffect(G, attacker, currentPlayer)) return false;
  if (
    zone === 'energyLine' &&
    !hasGrantedKeyword(attacker, 'attackFromEnergyLine', G, currentPlayer)
  )
    return false;
  if (hasTemporaryCannotAttackEffect(G, attacker, currentPlayer)) return false;
  return hasMustAttackIfAble(attacker, G) || !hasRequiredAttacker(G, currentPlayer);
}

/** Snipe replaces a life attack with an attack against an eligible character. */
export function canStartSnipeAttack(
  G: GameState,
  attacker: ReturnType<typeof getPlayerField>['frontLine'][number] | undefined,
  currentPlayer: string,
  zone: FieldZone,
): boolean {
  return (
    !!attacker &&
    canStartAttack(G, attacker, currentPlayer, zone) &&
    canDeclareSnipe(attacker, G, currentPlayer)
  );
}
