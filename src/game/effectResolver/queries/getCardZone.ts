import { GameState } from '@core-types';
import { cardAccess } from './cardAccess';

export function getCardZone(
  G: GameState,
  cardId: string,
  playerId: string,
): 'frontLine' | 'energyLine' | null {
  if (cardAccess.getCards(G, playerId, 'frontLine').some((c) => c?.gameCardId === cardId)) {
    return 'frontLine';
  }

  if (cardAccess.getCards(G, playerId, 'energyLine').some((c) => c?.gameCardId === cardId)) {
    return 'energyLine';
  }

  return null;
}
