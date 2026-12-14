import type { Field } from '@core-types';
import type { CardInstance } from './runtimeCard';

export function getCardFromField(field: Field, cardId: string): CardInstance {
  const cards = [
    ...field.frontLine,
    ...field.energyLine,
    ...field.hand,
    ...field.life,
    ...field.deck,
    ...field.sidelined,
    ...field.removal,
  ];
  const card = cards.find((c) => c.gameCardId === cardId);
  if (!card) throw new Error('Card not found in field');
  return card;
}
