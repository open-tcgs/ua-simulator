import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardColorSchema, CardInstance } from '@core-types';

/** Returns the rules colors currently represented by a card's identity. */
export function getEffectiveCardColors(card: CardInstance) {
  if (resolveCardDefinition(card).intrinsicColorIdentity?.colors === 'all') {
    return CardColorSchema.options;
  }

  return [resolveCardDefinition(card).color] as const;
}
