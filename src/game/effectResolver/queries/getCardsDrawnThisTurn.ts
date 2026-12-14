import type { GameState } from '@core-types';
import type { CardsDrawnThisTurnCount } from '../../../types/abilities/counts/cardsDrawnThisTurn';

export function getCardsDrawnThisTurn(
  G: GameState,
  playerId: string,
  targetField: CardsDrawnThisTurnCount['targetField'] = 'self',
): number {
  const opponentId = playerId === G.playerId ? G.playerTwoId : G.playerId;
  const recipient = targetField === 'opponent' ? opponentId : playerId;
  return G.turnHistory.events.reduce((total, event) => {
    if (event.type !== 'cardsDrawn') return total;
    return targetField === 'any' || event.playerId === recipient ? total + event.count : total;
  }, 0);
}
