import type { CardAbility } from '../../types/actions/publicTypes';

export function getPrintedAbilityTiming(ability: Pick<CardAbility, 'timing' | 'conditions'>) {
  if (
    (ability.timing === 'onAttack' || ability.timing === 'whenBlocking') &&
    ability.conditions?.some(({ type }) => type === 'isNotSource')
  ) {
    return undefined;
  }
  return ability.timing;
}
