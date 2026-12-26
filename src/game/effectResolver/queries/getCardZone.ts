import { GameState } from '@core-types';
import { getCards } from './cardAccess';

export function getCardZone(
  G: GameState,
  cardId: string,
  playerId: string,
): 'frontLine' | 'energyLine' | null {
  if (getCards(G, playerId, 'frontLine').some((c) => c?.gameCardId === cardId)) {
    return 'frontLine';
  }

  if (getCards(G, playerId, 'energyLine').some((c) => c?.gameCardId === cardId)) {
    return 'energyLine';
  }

  return null;
}
