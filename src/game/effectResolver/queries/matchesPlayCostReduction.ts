import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import {
  CardInstance,
  CardRestrictions,
  FieldEffect,
  GameState,
  PlayCostReductionScope,
  Zones,
} from '@core-types';
import { matchesRestrictions } from './matchesRestrictions';
import type { CardMatchContext } from './cardMatch/types';

export type PlayCostReductionEffect = Extract<FieldEffect, { type: 'playCostReduction' }>;

function matchesSourceZone(
  restrictions: PlayCostReductionEffect['restrictions'],
  sourceZone: string | undefined,
): boolean {
  return (
    !restrictions.zones || Boolean(sourceZone && restrictions.zones.includes(sourceZone as Zones))
  );
}

/**
 * Paired restrictions are a single contract. Generic card matching does not
 * interpret `zones`, so recurse through anyOf branches to keep each branch's
 * zone coupled to its other predicates. Legacy reductions retain their
 * existing generic matcher behavior.
 */
function matchesPairedRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions | undefined,
  context: CardMatchContext,
): boolean {
  if (!restrictions) return true;
  const { zones, anyOf, ...baseRestrictions } = restrictions;
  if (zones && (!context.zone || !zones.includes(context.zone as Zones))) return false;
  if (!matchesRestrictions(card, baseRestrictions, context)) return false;
  if (!anyOf || anyOf.length === 0) return true;
  return anyOf.some((branch) => matchesPairedRestrictions(card, branch, context));
}

function matchesPairedEffect(
  G: GameState,
  card: CardInstance,
  effect: PlayCostReductionEffect,
  playerId: string,
  sourceZone: string | undefined,
): boolean {
  if (effect.untilNextPlayOf === undefined || effect.duration !== 'turn') return false;
  if (!matchesSourceZone(effect.restrictions, sourceZone)) return false;
  if (!matchesSourceZone(effect.untilNextPlayOf, sourceZone)) return false;
  const context = {
    G,
    playerId,
    zone: sourceZone,
    effectiveTypeUse: 'playCost' as const,
    sourceCardId: effect.sourceCardId,
    skipProtectionCheck: true,
  };
  return (
    matchesPairedRestrictions(card, effect.restrictions, context) &&
    matchesPairedRestrictions(card, effect.untilNextPlayOf, context)
  );
}

function matchesEffectOwnerAndScope(
  effect: PlayCostReductionEffect,
  playerId: string,
  scope: PlayCostReductionScope,
): boolean {
  return effect.playerId === playerId && (!effect.appliesTo || effect.appliesTo.includes(scope));
}

function matchesLegacyEffect(
  G: GameState,
  card: CardInstance,
  effect: PlayCostReductionEffect,
  playerId: string,
  sourceZone: string | undefined,
  restrictions: PlayCostReductionEffect['restrictions'],
): boolean {
  if (restrictions.zones && (!sourceZone || !restrictions.zones.includes(sourceZone as Zones))) {
    return false;
  }
  return matchesRestrictions(card, restrictions, {
    G,
    playerId,
    zone: sourceZone,
    effectiveTypeUse: 'playCost' as const,
    sourceCardId: effect.sourceCardId,
    skipProtectionCheck: true,
  });
}

export function matchesPlayCostReduction(
  G: GameState,
  card: CardInstance,
  effect: PlayCostReductionEffect,
  playerId: string,
  sourceZone: string | undefined,
  restrictions = effect.restrictions,
  scope: PlayCostReductionScope = 'play',
): boolean {
  if (!matchesEffectOwnerAndScope(effect, playerId, scope)) return false;

  if (
    effect.useLimitPer === 'requiredEnergy' &&
    effect.usedRequiredEnergy?.includes(resolveCardDefinition(card).requiredEnergy)
  )
    return false;

  // Paired effects have one contract: both restrictions match, including
  // their own zones. Caller-supplied legacy restrictions cannot mask either.
  if (effect.playStateOverride === 'active') {
    return scope === 'play' && matchesPairedEffect(G, card, effect, playerId, sourceZone);
  }
  return matchesLegacyEffect(G, card, effect, playerId, sourceZone, restrictions);
}

export function getMatchingPlayCostReductions(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string | undefined,
  scope: PlayCostReductionScope,
): PlayCostReductionEffect[] {
  return G.fieldEffects.filter(
    (effect): effect is PlayCostReductionEffect =>
      effect.type === 'playCostReduction' &&
      matchesPlayCostReduction(G, card, effect, playerId, sourceZone, effect.restrictions, scope),
  );
}

export function getPlayStateOverride(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string | undefined,
  scope: PlayCostReductionScope = 'play',
): 'active' | undefined {
  for (const effect of G.fieldEffects) {
    if (
      effect.type === 'playCostReduction' &&
      effect.playStateOverride === 'active' &&
      matchesPlayCostReduction(G, card, effect, playerId, sourceZone, effect.restrictions, scope)
    ) {
      return 'active';
    }
  }
  return undefined;
}
