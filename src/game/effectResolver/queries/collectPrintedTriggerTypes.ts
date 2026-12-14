import type { CardInstance } from '../../atoms/runtimeCard';
import type { TriggerType } from '../../../types/abilities/triggerType';

export function collectPrintedTriggerTypes(cards: readonly CardInstance[]): Set<TriggerType> {
  const types = new Set<TriggerType>();
  for (const card of cards) {
    for (const ability of card.abilities ?? []) {
      if (ability.timing === 'onTrigger' && ability.triggerType) types.add(ability.triggerType);
    }
  }
  return types;
}
