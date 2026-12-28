import type { CardInstance } from '../../types/card/publicTypes';

export interface LeanZoneStorage {
  insert(cards: readonly CardInstance[], index?: number): void;
  remove(index: number, count: number): CardInstance[];
  replaceAt(index: number, card: CardInstance): void;
}

const zones = new WeakMap<CardInstance[], LeanZoneStorage>();

export function bindLeanZoneStorage(view: CardInstance[], storage: LeanZoneStorage) {
  zones.set(view, storage);
}

export function getLeanZoneStorage(view: CardInstance[]) {
  return zones.get(view);
}
