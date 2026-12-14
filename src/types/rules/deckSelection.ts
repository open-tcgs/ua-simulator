import type { SelectionStatSumMax } from './restrictions/selectionStatSumMax';
import type { MoveLookedCardsAction } from '../actions/deckWindow';

/** Constraints applied to a looked-card (deck-window) selection. */
export interface DeckSelectionRule {
  min: number;
  max: number;
  /** Card property whose value must be distinct across the selection. */
  uniqueProperty?: string;
  selectionStatSumMax?: SelectionStatSumMax;
  selectionSlots?: MoveLookedCardsAction['selectionSlots'];
}

/** Selected-card property values keyed by card id. */
export interface DeckSelectionPropertyValues extends Readonly<Record<string, unknown>> {
  selectionStatValues?: Readonly<Record<string, number>>;
  matchingSlots?: Readonly<Record<string, readonly number[]>>;
}
