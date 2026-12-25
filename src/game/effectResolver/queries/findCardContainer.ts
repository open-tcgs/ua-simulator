import type { CardInstanceId } from '../../../types/card/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { getContainer, type CardContainer } from './cardAccess';

export type FindCardContainerResults = CardContainer;

export function findCardContainer(G: GameState, cardId: CardInstanceId): CardContainer {
  return getContainer(G, cardId);
}
