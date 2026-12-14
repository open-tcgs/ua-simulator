import { CardColorSchema, CardInstance } from '@core-types';

/** Returns the rules colors currently represented by a card's identity. */
export function getEffectiveCardColors(card: CardInstance) {
  if (card.intrinsicColorIdentity?.colors === 'all') {
    return CardColorSchema.options;
  }

  return [card.color] as const;
}
