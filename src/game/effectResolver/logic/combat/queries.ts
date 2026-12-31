import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { CardInstance, CombatState, FieldZone, GameState } from '@core-types';
import { getPower } from '../../queries';
import { isResting } from '../../../selectors/cardRuntime';
import { matchesRestrictions } from '../../queries';
import { getPlayerField } from '../../queries/getPlayerField';
import { getPlayerAttackCount } from '../../queries/getPlayerAttackCount';
import { hasGrantedKeyword, hasMustAttackIfAble } from '../../queries/cardKeywords';
import { fieldEffectSources, hasLiveEffectAbility } from '../../queries/liveEffectProviders';
import { hasCombatReplacementRestriction } from '../../queries/hasCombatReplacementRestriction';
import { someResolvedFieldEffect } from '../../resolvedFieldEffects';

export const isLegalAttacker = (G: GameState, card: CardInstance, playerId: string): boolean => {
  // Basic checks: not rested, has power, etc.
  if (isResting(card)) return false;
  if (hasCannotAttackEffect(G, card, playerId)) return false;

  return true;
};

export function hasAbleMustAttackIfAbleAttacker(G: GameState, playerId: string): boolean {
  return hasRequiredAttacker(G, playerId, opponentRequiresAttack(G, playerId));
}

export function hasRequiredAttacker(G: GameState, playerId: string, requireAll = false): boolean {
  const field = getPlayerField(G, playerId);
  return [
    ...field.frontLine.map(toAttackerCandidate('frontLine')),
    ...field.energyLine.map(toAttackerCandidate('energyLine')),
  ].some(({ card, zone }) => {
    if (!card || resolveCardDefinition(card).type !== 'character') return false;
    if (!requireAll && !hasMustAttackIfAble(card, G)) return false;
    if (zone === 'energyLine' && !hasGrantedKeyword(card, 'attackFromEnergyLine', G, playerId))
      return false;
    return isLegalAttacker(G, card, playerId) && !hasTemporaryCannotAttackEffect(G, card, playerId);
  });
}

function opponentRequiresAttack(G: GameState, playerId: string): boolean {
  const opponentId = playerId === G.playerId ? G.playerTwoId : G.playerId;
  if (!opponentId) return false;
  for (const source of fieldEffectSources(G, opponentId, ['frontLine', 'energyLine'])) {
    if (
      hasLiveEffectAbility(
        G,
        source,
        { playerId: opponentId },
        {
          route: 'self',
          selectAbility: (ability) =>
            ability.timing === 'continuous' && !!ability.opponentMustAttackIfAble,
        },
      )
    ) {
      return true;
    }
  }
  return false;
}

type AttackerCandidate = {
  card: CardInstance;
  zone: Extract<FieldZone, 'frontLine' | 'energyLine'>;
};

function toAttackerCandidate(zone: AttackerCandidate['zone']) {
  return (card: CardInstance): AttackerCandidate => ({ card, zone });
}

export function hasTemporaryCannotAttackEffect(
  G: GameState,
  attacker: CardInstance,
  playerId: string,
): boolean {
  return someResolvedFieldEffect(G, 'attackingRestriction', (effect) => {
    if (
      effect.playerAttackLimit !== undefined &&
      (effect.playerId !== playerId ||
        getPlayerAttackCount(G.turnHistory, playerId) < effect.playerAttackLimit)
    ) {
      return false;
    }
    if (effect.targetCardIds && !effect.targetCardIds.includes(attacker.gameCardId)) return false;
    return matchesRestrictions(attacker, effect.restrictions, {
      G,
      playerId: effect.playerId ?? playerId,
      sourceCardId: effect.sourceCardId,
      skipProtectionCheck: true,
    });
  });
}

export function hasCannotAttackEffect(G: GameState, card: CardInstance, playerId: string): boolean {
  return hasCombatReplacementRestriction(G, card, playerId, 'cannotAttack', 'crossCard');
}

export function hasCannotBlockEffect(G: GameState, card: CardInstance, playerId: string): boolean {
  return hasCombatReplacementRestriction(G, card, playerId, 'cannotBlock', 'crossCard');
}

export const isLegalBlocker = (
  G: GameState,
  blocker: CardInstance,
  playerId: string,
  combatState: CombatState,
): boolean => {
  if (isResting(blocker)) return false;
  if (hasCannotBlockEffect(G, blocker, playerId)) return false;

  const bp = getPower(blocker, G, playerId);

  // Rule: can't be blocked by BP <= <VALUE>
  if (combatState.cantBeBlockedBpLessEqual !== undefined) {
    const res = bp <= combatState.cantBeBlockedBpLessEqual;
    if (res) {
      return false;
    }
  }

  // Rule: can't be blocked by BP >= <VALUE>
  if (combatState.cantBeBlockedBpGreaterEqual !== undefined) {
    if (bp >= combatState.cantBeBlockedBpGreaterEqual) {
      return false;
    }
  }

  return true;
};
