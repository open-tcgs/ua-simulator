import type { Field } from '../../types/gameState/field';

export function getActiveApCount(field: Field): number {
  return field.apLine.reduce(
    (count, card) => count + (card.isAvailable && !card.isUsed ? 1 : 0),
    0,
  );
}

/**
 * Synchronizes the apAvailable count with the current state of apLine.
 * Should be called whenever isUsed or isAvailable on an AP card is modified.
 */
export const updateApAvailable = (field: Field) => {
  field.apAvailable = getActiveApCount(field);
};
