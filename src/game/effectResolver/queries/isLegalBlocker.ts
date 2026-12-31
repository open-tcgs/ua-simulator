import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, CombatState, GameState } from '@core-types';
import { getActiveRequiredEnergyProfiles } from './cardMatch/helpers/energyProfiles';
import { getPower } from './getPower';
import { getPlayerAttackCount } from './getPlayerAttackCount';
import { matchesRestrictions } from './matchesRestrictions';
import { getAttackKeywordRules } from './cardKeywords';
import { getGameCardId } from '../../selectors/cardRuntime';
import { findCardContainer } from './findCardContainer';
import { getAttacker as getCurrentAttacker } from './getAttacker';
import { hasCombatReplacementRestriction } from './hasCombatReplacementRestriction';
import { someResolvedFieldEffect } from '../resolvedFieldEffects';
import type { CombatRestriction } from '../../../types/actions/abilityShared';
import { liveEffectAbilities } from './liveEffectProviders';

/**
 * Checks if a unit is allowed to block based on restrictions in the current CombatState.
 * These restrictions are typically set by the attacker's abilities.
 */
export function isLegalBlocker(
  G: GameState,
  card: CardInstance,
  playerId: string,
  combatState: CombatState | undefined,
): boolean {
  if (!combatState) return true;

  const bp = getPower(card, G, playerId);
  const rules = getBlockRules(G, combatState);

  return !(
    hasCannotBlockEffect(G, card, playerId, combatState) ||
    isBlockedByAttackerRestrictions(G, card, combatState.attackerId, rules.attacker) ||
    isBlockedByBp(bp, rules.bpLessEqual, rules.bpGreaterEqual) ||
    isBlockedByRequiredEnergy(card, rules.energyGreaterEqual)
  );
}

function hasCannotBlockEffect(
  G: GameState,
  card: CardInstance,
  playerId: string,
  combatState: CombatState,
): boolean {
  return (
    hasCombatReplacementRestriction(G, card, playerId, 'cannotBlock', 'liveField') ||
    hasTemporaryCannotBlockEffect(G, card, playerId, combatState)
  );
}

function hasTemporaryCannotBlockEffect(
  G: GameState,
  card: CardInstance,
  playerId: string,
  combatState: CombatState,
): boolean {
  const cardId = getGameCardId(card);

  return someResolvedFieldEffect(G, 'blockingRestriction', (effect) => {
    if (effect.targetCardIds) {
      if (!effect.targetCardIds.includes(cardId)) return false;
    } else if (!effect.restrictions) {
      return false;
    }
    if (!blockingRestrictionAppliesToCurrentAttack(G, card, playerId, combatState, effect))
      return false;
    // A numeric BP range selects recipients. A live predicate such as bpBelowBase
    // still applies to the chosen card when it attempts to block.
    const restrictions =
      effect.targetCardIds &&
      effect.restrictions &&
      effect.restrictions.currentAttacker === undefined
        ? { ...effect.restrictions, bpMin: undefined, bpMax: undefined }
        : effect.restrictions;
    return matchesRestrictions(card, restrictions, {
      G,
      playerId: effect.playerId ?? playerId,
      sourceCardId: effect.sourceCardId,
      skipProtectionCheck: true,
    });
  });
}

type BlockingEffect = Extract<GameState['fieldEffects'][number], { type: 'blockingRestriction' }>;

function matchesRestrictedAttacker(G: GameState, combatState: CombatState, effect: BlockingEffect) {
  if (!effect.attackerRestrictions) return true;
  const attacker = getCurrentAttacker(G, combatState);
  if (!attacker) return false;
  return matchesRestrictions(attacker, effect.attackerRestrictions, {
    G,
    playerId: effect.playerId,
    cardOwnerId: combatState.attackerId ?? undefined,
    sourceCardId: effect.sourceCardId,
    skipProtectionCheck: true,
  });
}

function blockingRestrictionAppliesToCurrentAttack(
  G: GameState,
  card: CardInstance,
  playerId: string,
  combatState: CombatState,
  effect: BlockingEffect,
): boolean {
  if (!matchesRestrictedAttacker(G, combatState, effect)) return false;
  if (!effect.blockingScope) return true;
  if (effect.blockingScope.type !== 'firstAttackByRestrictedCardOpponent') return false;
  if (!effect.targetCardIds?.includes(getGameCardId(card))) return false;
  if (!combatState.attackerId) return false;

  const restrictedCardOpponent = getRestrictedCardOpponent(G, card, playerId);
  return (
    combatState.attackerId === restrictedCardOpponent &&
    isFirstAttackByPlayer(G, combatState.attackerId)
  );
}

function getRestrictedCardOpponent(
  G: GameState,
  card: CardInstance,
  fallbackPlayerId: string,
): string | undefined {
  const restrictedCardController =
    findCardContainer(G, getGameCardId(card))?.playerId ?? fallbackPlayerId;
  if (restrictedCardController === G.playerId) return G.playerTwoId;
  if (restrictedCardController === G.playerTwoId) return G.playerId;
  return undefined;
}

function isFirstAttackByPlayer(G: GameState, playerId: string): boolean {
  return getPlayerAttackCount(G.turnHistory, playerId) === 1;
}

function isBlockedByRequiredEnergy(card: CardInstance, energyGreaterEqual?: number): boolean {
  // Blocking compares printed values plus all-location alternatives. Deck
  // identities and discounts for playing the card are inactive on the field.
  return (
    energyGreaterEqual !== undefined &&
    getActiveRequiredEnergyProfiles(card).some(
      (profile) => profile.requiredEnergy >= energyGreaterEqual,
    )
  );
}

function isBlockedByAttackerRestrictions(
  G: GameState,
  card: CardInstance,
  attackerId: CombatState['attackerId'],
  attacker?: CardInstance,
): boolean {
  if (!attacker || !attackerId) return false;
  const excludesBlocker = ({ unblockableBy }: CombatRestriction, sourceCardId?: string) =>
    matchesRestrictions(card, unblockableBy, {
      G,
      playerId: attackerId,
      sourceCardId,
      skipProtectionCheck: true,
    });
  if (resolveCardDefinition(attacker).combatRestrictions?.some((restriction) => excludesBlocker(restriction))) return true;
  for (const ability of liveEffectAbilities(
    G,
    attacker,
    { playerId: attackerId },
    {
      route: 'self',
      selectAbility: (candidate) =>
        candidate.timing === 'continuous' && candidate.combatRestrictions !== undefined,
    },
  )) {
    if (
      ability.combatRestrictions?.some((restriction) =>
        excludesBlocker(restriction, attacker.gameCardId),
      )
    )
      return true;
  }
  return false;
}

function isBlockedByBp(bp: number, bpLessEqual?: number, bpGreaterEqual?: number): boolean {
  if (bpLessEqual !== undefined && bp <= bpLessEqual) return true;
  return bpGreaterEqual !== undefined && bp >= bpGreaterEqual;
}

function getBlockRules(G: GameState, combatState: CombatState) {
  const attacker: CardInstance | undefined = getCurrentAttacker(G, combatState) ?? undefined;
  const rules = attacker && getAttackKeywordRules(attacker, G, combatState.attackerId ?? undefined);
  return {
    attacker,
    bpLessEqual: rules?.cantBeBlockedBpLessEqual ?? combatState.cantBeBlockedBpLessEqual,
    bpGreaterEqual: rules?.cantBeBlockedBpGreaterEqual ?? combatState.cantBeBlockedBpGreaterEqual,
    energyGreaterEqual:
      rules?.cantBeBlockedEnergyGreaterEqual ?? combatState.cantBeBlockedEnergyGreaterEqual,
  };
}
