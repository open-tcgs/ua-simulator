import type { CardInstance, CardInstanceId } from '../../../types/card/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { getCard } from './cardAccess';

export function findCardById(G: GameState, cardId: CardInstanceId): CardInstance | null {
  return getCard(G, cardId);
}
