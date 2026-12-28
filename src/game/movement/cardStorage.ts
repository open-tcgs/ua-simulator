import { editRegistryBucket, replaceRegistryBucket } from './cardRegistryTransition';
import { getLeanZoneStorage } from './leanZoneStorage';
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
  restore(container: CardInstance[], cards: readonly CardInstance[], index?: number): void;
  remove(container: CardInstance[], index: number, count?: number): CardInstance[];
  replaceAt(container: CardInstance[], index: number, card: CardInstance): void;
  replaceZone<Owner, Key extends CardZoneKey<Owner>>(
    owner: Owner,
    zone: Key,
    cards: Owner[Key],
  ): void;
}

export function clearPrivateWindowHandEntry(card: CardInstance): CardInstance {
  if (!card.privateWindowHandEntry) return card;
  const copy = { ...card };
  delete copy.privateWindowHandEntry;
  return copy;
}

function endPrivateWindowHandEntry(card: CardInstance): CardInstance {
  if (!card.privateWindowHandEntry) return card;
  try {
    delete card.privateWindowHandEntry;
    return card;
  } catch {
    return clearPrivateWindowHandEntry(card);
  }
}

export function clearRevealedWindowHandEntries(
  hand: CardInstance[],
  revealedIds: readonly string[],
): void {
  hand.forEach((card, index) => {
    if (card.privateWindowHandEntry && revealedIds.includes(card.gameCardId)) {
      cardStorage.replaceAt(hand, index, endPrivateWindowHandEntry(card));
    }
  });
}

function insertAt(container: CardInstance[], cards: readonly CardInstance[], index?: number): void {
  const lean = getLeanZoneStorage(container);
  if (lean) return lean.insert(cards, index);
  editRegistryBucket(
    container,
    (ids) => ids.splice(index ?? ids.length, 0, ...cards.map((card) => card?.gameCardId ?? null)),
    () => {
      if (index === undefined) container.push(...cards);
      else container.splice(index, 0, ...cards);
    },
  );
}

/** Internal writes preserve live draft references and existing zone ordering. */
export const cardStorage: Readonly<CardStorage> = Object.freeze({
  ensureAttachments(card) {
    if (card.cardsUnder) return card.cardsUnder;
    const attachments: CardInstance[] = [];
    card.cardsUnder = attachments;
    replaceRegistryBucket(card, undefined, attachments);
    return attachments;
  },
  insert(container, cards, index) {
    // A private hand entry ends when the instance is inserted into a new zone.
    const incoming = cards.some((card) => card.privateWindowHandEntry)
      ? cards.map(endPrivateWindowHandEntry)
      : cards;
    insertAt(container, incoming, index);
  },
  // A temporary extraction can return cards to the same entrance state.
  restore: insertAt,
  remove(container, index, count = 1) {
    const lean = getLeanZoneStorage(container);
    if (lean) return lean.remove(index, count);
    return editRegistryBucket(
      container,
      (ids) => ids.splice(index, count),
      () => container.splice(index, count),
    );
  },
  replaceAt(container, index, card) {
    const lean = getLeanZoneStorage(container);
    if (lean) return lean.replaceAt(index, card);
    editRegistryBucket(
      container,
      (ids) => {
        ids[index] = card.gameCardId;
      },
      () => {
        container[index] = card;
      },
    );
  },
  replaceZone(owner, zone, cards) {
    const previous = owner[zone];
    owner[zone] = cards;
    replaceRegistryBucket(owner, previous, owner[zone]);
  },
} satisfies CardStorage);
