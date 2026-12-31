import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance } from '@core-types';

/**
 * Resolves a dynamic value from a card attribute using a multiplier.
 * Supported attributes: requiredEnergy, power, apCost.
 */
export function resolveDynamicValue(
  card: CardInstance,
  attribute: 'requiredEnergy' | 'power' | 'apCost',
  multiplier: number,
): number {
  const attrMap: Record<string, (c: CardInstance) => number> = {
    requiredEnergy: (c) => resolveCardDefinition(c).requiredEnergy ?? 0,
    power: (c) => resolveCardDefinition(c).power ?? 0,
    apCost: (c) => resolveCardDefinition(c).apCost ?? 0,
  };

  const getter = attrMap[attribute];
  const baseValue = getter ? getter(card) : 0;
  return Math.floor(baseValue * multiplier);
}
