import { CardInstance, GameState } from '@core-types';
import { findCardById } from '../effectResolver/queries';

export const getSourceCard = (G: GameState, sourceCardId: string): CardInstance | null => {
  return findCardById(G, sourceCardId) ?? null;
};

export const getSourceCardId = (sourceCard: CardInstance, fallbackSourceCardId: string): string => {
  return sourceCard.gameCardId || fallbackSourceCardId;
};
