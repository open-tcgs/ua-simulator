import type { CardVisibility } from '@core-types';

type CardUnderVisibility = Pick<{ visibility?: CardVisibility }, 'visibility'>;

/**
 * Returns whether a viewer may see the face of a card attached beneath a parent card.
 *
 * Cards-under are owner-readable regardless of their stored visibility. Anyone else,
 * including a spectator with no player id, may see only cards marked public.
 */
export function canViewerSeeCardUnderFace(
  card: CardUnderVisibility,
  ownerPlayerId: string,
  viewerPlayerId: string | undefined,
): boolean {
  return viewerPlayerId === ownerPlayerId || (card.visibility ?? 'public') === 'public';
}
