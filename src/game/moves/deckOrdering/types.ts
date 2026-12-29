import type { INVALID_MOVE } from 'boardgame.io/core';

export type OrderCardsArgs = {
  order: string[];
  position: 'top' | 'bottom';
  selectedIds?: string[];
  splitOrder?: { top: string[]; bottom: string[] };
  destinationChoice?: string;
};

export type ResolveLookedCardPlayArgs = {
  lookId: string;
  selectedCardId?: string;
  placement?: 'frontLine' | 'energyLine';
  playMode?: 'play' | 'raid';
  remainderOrder?: string[];
  disposition?: 'play' | 'hand';
};

export type OrderCardsResult = { selectionCount: number; stage?: string } | typeof INVALID_MOVE;

export const DECK_WINDOW_ACTION_TYPES = new Set([
  'moveLookedCards',
  'playLookedCards',
  'placeRemainingLookedCards',
  'chooseLookedCardsDestination',
]);
