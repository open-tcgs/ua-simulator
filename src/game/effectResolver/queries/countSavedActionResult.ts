import type { GameState } from '../../../types/gameState/state';
import type { CardRestrictions } from '../../../types/rules/restrictions/schema';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { findCardById } from './findCardById';
import { matchesRestrictions } from './matchesRestrictions';

export function countSavedActionResult(
  G: GameState,
  playerId: string,
  resultKey: string,
  restrictions?: CardRestrictions,
  sourceCardId?: string,
): number {
  const cardIds = getSavedActionResult(G, resultKey);
  if (!Array.isArray(cardIds)) return 0;
  if (!restrictions) return cardIds.length;

  return cardIds.filter((cardId) => {
    const card = findCardById(G, cardId);
    return card && matchesRestrictions(card, restrictions, { G, playerId, sourceCardId });
  }).length;
}
