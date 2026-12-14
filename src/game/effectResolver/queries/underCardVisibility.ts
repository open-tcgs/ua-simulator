import { CardInstance, CardRestrictions, CardVisibility } from '@core-types';

function normalizeUnderVisibility(visibility?: CardVisibility) {
  return visibility === 'hidden' ? 'private' : visibility;
}

export function underCardVisibilityMatches(
  card: CardInstance,
  visibility: CardVisibility | undefined,
): boolean {
  return (
    visibility === undefined ||
    normalizeUnderVisibility(card.visibility) === normalizeUnderVisibility(visibility)
  );
}

export function normalizeUnderCardRestrictions<T extends CardRestrictions | undefined>(
  restrictions: T,
): T {
  if (!restrictions) return restrictions;

  const visibility = restrictions.visibility === 'hidden' ? 'private' : restrictions.visibility;

  if (visibility === restrictions.visibility) {
    return restrictions;
  }

  return {
    ...restrictions,
    visibility,
  } as T;
}
