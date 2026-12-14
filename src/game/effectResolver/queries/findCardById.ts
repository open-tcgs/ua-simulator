import { CardInstance, CardInstanceId, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';

export function findCardById(G: GameState, cardId: CardInstanceId): CardInstance | null {
  const result = findCardContainer(G, cardId);
  return result ? result.container.find((c) => c?.gameCardId === cardId) || null : null;
}
