import { CardInstance, GameState } from '@core-types';
import { getGameCardId } from '../../selectors/cardRuntime';
import { liveEffectAbilities } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';
import { isTargetProtected } from './isTargetProtected';
import { canAffordTargetingTaxes, getTargetingTaxesForCard } from './targetingTaxes';
import { resolvedFieldEffects } from '../resolvedFieldEffects';

function* getStaticSnipeRestrictions(G: GameState, attacker: CardInstance, playerId: string) {
  const providers = liveEffectAbilities(
    G,
    attacker,
    { playerId },
    {
      route: 'self',
      selectAbility: (ability) =>
        ability.timing === 'continuous' && !!ability.snipeTargetRestrictions,
    },
  );
  for (const ability of providers) {
    if (ability.snipeTargetRestrictions) yield ability.snipeTargetRestrictions;
  }
}

export function isLegalSnipeTarget(
  G: GameState,
  target: CardInstance,
  attacker: CardInstance,
  attackerPlayerId: string,
): boolean {
  if (isTargetProtected(G, target, getGameCardId(attacker), attackerPlayerId, 'snipe')) {
    return false;
  }

  const context = {
    G,
    playerId: attackerPlayerId,
    turnPlayerId: attackerPlayerId,
    sourceCardId: getGameCardId(attacker),
    skipProtectionCheck: true,
  };
  for (const restrictions of getStaticSnipeRestrictions(G, attacker, attackerPlayerId)) {
    if (!matchesRestrictions(target, restrictions, context)) return false;
  }

  for (const effect of resolvedFieldEffects(G, 'snipeTargetRestriction')) {
    if (
      effect.attackerCardIds.includes(getGameCardId(attacker)) &&
      !matchesRestrictions(target, effect.restrictions, context)
    ) {
      return false;
    }
  }
  const taxes = getTargetingTaxesForCard(G, getGameCardId(target), context, 'snipe');
  return taxes.length === 0 || canAffordTargetingTaxes(G, taxes, context);
}

export function getLegalSnipeTargetIds(
  G: GameState,
  attacker: CardInstance,
  attackerPlayerId: string,
  targets: CardInstance[],
): string[] {
  return targets
    .filter((target) => isLegalSnipeTarget(G, target, attacker, attackerPlayerId))
    .map((target) => getGameCardId(target));
}
