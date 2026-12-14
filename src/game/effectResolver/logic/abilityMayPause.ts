import type { CardAbility, EffectAction } from '../../../types/actions/publicTypes';

/**
 * Damage is normally a non-interactive action, but replacement providers can
 * suspend it for a native choice. Such abilities need an active queued
 * resolution so the action and following actions resume after that choice.
 */
export function abilityMayPauseOnDamage(
  ability: CardAbility,
  actions: EffectAction[] = ability.actions as EffectAction[],
): boolean {
  return actions.some((action) => action.type === 'dealDamage');
}
