import type { CardInstance, CardVisibility } from '@core-types';
import { cardStorage } from './movement/cardStorage';

type HiddenInfoZone = 'deck' | 'hand' | 'life';

function getZoneVisibility(zone: HiddenInfoZone): CardVisibility {
  switch (zone) {
    case 'deck':
      return 'hidden';
    case 'hand':
      return 'private';
    case 'life':
      return 'hidden';
  }
}

export function setCardVisibilityForZone(card: CardInstance, zone: HiddenInfoZone) {
  const visibility = getZoneVisibility(zone);
  if (card.visibility === visibility) {
    return card;
  }

  try {
    card.visibility = visibility;
    return card;
  } catch {
    return {
      ...card,
      visibility,
    };
  }
}

export function setCardVisibilityPublic(card: CardInstance) {
  if (card.visibility === 'public') {
    return card;
  }

  try {
    card.visibility = 'public';
    return card;
  } catch {
    return {
      ...card,
      visibility: 'public' as const,
    };
  }
}

export function setCardsVisibilityForZone(cards: CardInstance[], zone: HiddenInfoZone) {
  cards.forEach((card, index) => {
    cardStorage.replaceAt(cards, index, setCardVisibilityForZone(card, zone));
  });
  if (zone === 'deck') {
    refreshTopDeckVisibility(cards);
  }
}

export function refreshTopDeckVisibility(deck: CardInstance[]) {
  deck.forEach((card, index) => {
    const isTopCard = index === deck.length - 1;
    if (isTopCard && card.visibility === 'public') {
      return;
    }
    if (card.visibility === 'hidden') {
      return;
    }
    try {
      card.visibility = 'hidden';
    } catch {
      cardStorage.replaceAt(deck, index, { ...card, visibility: 'hidden' });
    }
  });
}

export function isOrderedZonePlacementUnchanged(
  cards: CardInstance[],
  cardId: string,
  zone: 'deck' | 'life',
  location: 'top' | 'bottom' = 'top',
  faceUp = false,
): boolean {
  const bottom = zone === 'deck' && location === 'bottom';
  const card = bottom ? cards[0] : cards.at(-1);
  const visibility = faceUp && (!bottom || cards.length === 1) ? 'public' : 'hidden';
  return card?.gameCardId === cardId && card.visibility === visibility;
}
