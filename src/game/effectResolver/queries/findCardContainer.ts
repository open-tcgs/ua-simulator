import type { CardInstanceId } from '../../../types/card/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { cardAccess, type CardContainer } from './cardAccess';

export type FindCardContainerResults = CardContainer;

export function findCardContainer(G: GameState, cardId: CardInstanceId): CardContainer {
  return cardAccess.getContainer(G, cardId);
}
