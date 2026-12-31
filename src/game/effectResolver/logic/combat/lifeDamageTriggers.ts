import { getPrintedAbilities } from '../../../selectors/cardDefinitionResolver';
import { CardAbility, CardInstance, GameState, TriggerType } from '@core-types';
import { getAttacker } from '../../queries';
import { conditionsMet } from '../../queries/conditions';
import { isAbilitySuppressed } from '../../queries/isAbilitySuppressed';
import { getAllAbilities, getGrantedAbilities } from '../../../selectors/cardRuntime';

function getSuppressedTriggerTypesOnDamage(G: GameState): Set<TriggerType> {
  const attacker = getAttacker(G);
  const suppressed = new Set<TriggerType>();

  const playerId = G.combatState.attackerId;
  if (!attacker || !playerId) return suppressed;

  for (const ability of getAllAbilities(attacker, G)) {
    if (ability.timing !== 'continuous' || isAbilitySuppressed(attacker, ability, G)) continue;
    if (
      !conditionsMet(G, ability, attacker.gameCardId, playerId, {
        playerId,
        turnPlayerId: playerId,
        triggeringCardId: attacker.gameCardId,
      })
    )
      continue;

    for (const triggerType of ability.suppressTriggerTypesOnDamage ?? []) {
      suppressed.add(triggerType);
    }
  }

  return suppressed;
}

function isSuppressedOnTriggerAbility(
  ability: CardAbility,
  suppressedTriggerTypes: Set<TriggerType>,
): boolean {
  return (
    ability.timing === 'onTrigger' &&
    ability.triggerType !== undefined &&
    suppressedTriggerTypes.has(ability.triggerType)
  );
}

export function filterSuppressedLifeDamageTriggers(
  G: GameState,
  revealedCard: CardInstance,
): CardInstance & { abilities: readonly CardAbility[] } {
  const suppressedTriggerTypes = getSuppressedTriggerTypesOnDamage(G);
  const grants = getGrantedAbilities(revealedCard, G);
  if (
    suppressedTriggerTypes.size === 0 &&
    grants.length === (revealedCard.tempAbilities?.length ?? 0)
  )
    return 'abilities' in revealedCard && Array.isArray(revealedCard.abilities)
      ? { ...revealedCard, abilities: revealedCard.abilities }
      : { ...revealedCard, abilities: getPrintedAbilities(revealedCard) };

  return {
    ...revealedCard,
    abilities: getPrintedAbilities(revealedCard).filter(
      (ability) => !isSuppressedOnTriggerAbility(ability, suppressedTriggerTypes),
    ),
    tempAbilities: grants.filter(
      (ability) => !isSuppressedOnTriggerAbility(ability, suppressedTriggerTypes),
    ),
  };
}
