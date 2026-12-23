import type { CardInstance, CardInstanceId } from '../../../types/card/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { cardAccess } from './cardAccess';

export function findCardById(G: GameState, cardId: CardInstanceId): CardInstance | null {
  return cardAccess.getCard(G, cardId);
}
