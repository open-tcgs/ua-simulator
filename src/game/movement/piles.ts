import { cardStorage } from './cardStorage';
import type { CardInstance } from '../atoms/runtimeCard';
import type { DeckEdge } from '../../types/primitives/deckEdge';
import type { Field } from '../../types/gameState/field';
import { refreshTopDeckVisibility, setCardsVisibilityForZone } from '../visibility';
import type { DrawTransferRequest, DrawTransferResult } from './contracts';

export function placeCardsInDeck(
  deck: CardInstance[],
  cards: CardInstance[],
  moveLocation: 'top' | 'bottom' = 'top',
  faceUpTopCard: boolean = false,
) {
  setCardsVisibilityForZone(cards, 'deck');
  if (faceUpTopCard && cards[0]) {
    try {
      cards[0].visibility = 'public';
    } catch {
      cards[0] = {
        ...cards[0],
        visibility: 'public',
      };
    }
  }

  if (moveLocation === 'bottom') {
    cardStorage.insert(deck, cards, 0);
  } else {
    cardStorage.insert(deck, cards.slice().reverse());
  }

  refreshTopDeckVisibility(deck);
}

/** Remove cards from a pile end and return them in their original storage order. */
export function takeCardsFromPile(
  pile: CardInstance[],
  requestedCount: number,
  sourceEdge: DeckEdge = 'top',
): CardInstance[] {
  const count = Math.min(pile.length, Math.trunc(requestedCount));
  if (!(count > 0)) return [];
  return sourceEdge === 'bottom'
    ? cardStorage.remove(pile, 0, count)
    : cardStorage.remove(pile, -count, count);
}

/** Draw from the chosen deck end and preserve the legacy destination order. */
export function transferDeckDraw(field: Field, request: DrawTransferRequest): DrawTransferResult {
  const { requestedCount, destination, sourceEdge } = request;
  const drawn = takeCardsFromPile(field.deck, requestedCount, sourceEdge);
  if (drawn.length === 0) return { count: 0 };
  const last = sourceEdge === 'bottom' ? drawn.at(-1) : drawn[0];
  const lastDrawn = last && { cardId: last.gameCardId, sourceVisibility: last.visibility };
  setCardsVisibilityForZone(drawn, destination);
  cardStorage.insert(field[destination], drawn);
  refreshTopDeckVisibility(field.deck);
  return { count: drawn.length, lastDrawn };
}
