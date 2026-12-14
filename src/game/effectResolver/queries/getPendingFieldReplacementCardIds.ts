import type { GameState } from '@core-types';
import { getCompletedPendingPlayCardIds } from '../../actions/saveActionResult';
import { getPlayerField } from './getPlayerField';

export function getPendingFieldReplacementCardIds(
  G: GameState,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
): string[] {
  // Cards entering together cannot displace one another.
  const playedTogether = new Set(getCompletedPendingPlayCardIds(G));
  return getPlayerField(G, playerId)
    [zone].filter(Boolean)
    .map((card) => card.gameCardId)
    .filter((cardId) => !playedTogether.has(cardId));
}
