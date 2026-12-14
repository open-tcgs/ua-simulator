export const MAIN_DECK_SIZE = 50;
export const AP_DECK_SIZE = 3;

export function getDeckSizeError(
  deck: readonly unknown[] | undefined,
  apCards?: readonly unknown[],
): string | undefined {
  if (
    (deck !== undefined && !Array.isArray(deck)) ||
    (apCards !== undefined && !Array.isArray(apCards))
  ) {
    return 'Decks and AP selections must be submitted as lists of cards.';
  }

  return getDeckCountError(deck?.length ?? MAIN_DECK_SIZE, apCards?.length ?? 0);
}

export function getDeckCountError(mainCount: number, apCount: number): string | undefined {
  if (mainCount !== MAIN_DECK_SIZE) {
    return `A playable deck must contain exactly ${MAIN_DECK_SIZE} main-deck cards (currently ${mainCount}).`;
  }
  if (apCount > AP_DECK_SIZE) {
    return `A playable deck can contain up to ${AP_DECK_SIZE} AP cards (currently ${apCount}).`;
  }
}
