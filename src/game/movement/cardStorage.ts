import type { CardInstance } from '../../types/card/publicTypes';
import type { FieldZone } from '../../types/gameState/field';

type CardZoneProperty =
  | FieldZone
  | 'cardsUnder'
  | 'cards'
  | 'selectedCards'
  | 'resolution'
  | 'revealedCards';
type CardZoneKey<Owner> = {
  [Key in keyof Owner]-?: Key extends CardZoneProperty
    ? Owner[Key] extends CardInstance[] | undefined
      ? Key
      : never
    : never;
}[keyof Owner];

/** Owns card membership and order in the current array-backed game state. */
export interface CardStorage {
  ensureAttachments(card: CardInstance): CardInstance[];
  insert(container: CardInstance[], cards: readonly CardInstance[], index?: number): void;
  remove(container: CardInstance[], index: number, count?: number): CardInstance[];
  replaceAt(container: CardInstance[], index: number, card: CardInstance): void;
  replaceZone<Owner, Key extends CardZoneKey<Owner>>(
    owner: Owner,
    zone: Key,
    cards: Owner[Key],
  ): void;
}

/** Internal writes preserve live draft references and existing zone ordering. */
export const cardStorage: Readonly<CardStorage> = Object.freeze({
  ensureAttachments(card) {
    return (card.cardsUnder ??= []);
  },
  insert(container, cards, index) {
    if (index === undefined) container.push(...cards);
    else container.splice(index, 0, ...cards);
  },
  remove(container, index, count = 1) {
    return container.splice(index, count);
  },
  replaceAt(container, index, card) {
    container[index] = card;
  },
  replaceZone(owner, zone, cards) {
    owner[zone] = cards;
  },
} satisfies CardStorage);
