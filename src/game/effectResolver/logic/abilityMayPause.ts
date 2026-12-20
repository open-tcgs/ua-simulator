import type { CardAbility, EffectAction } from '../../../types/actions/publicTypes';

/**
 * Damage can pause for a replacement decision or Life selection. Keep the
 * ability queued so the action and its remaining actions resume afterward.
 */
export function abilityMayPauseOnDamage(
  ability: CardAbility,
  actions: EffectAction[] = ability.actions as EffectAction[],
): boolean {
  return actions.some((action) => action.type === 'dealDamage');
}
