import { CardInstance, CardsUnder } from '@core-types';

export function getDisplayableCardsUnder(card?: CardInstance | null): CardsUnder[] {
  if (!card?.cardsUnder?.length) {
    return [];
  }

  if (!card.isRaided || !card.raidedCard) {
    return card.cardsUnder;
  }

  return card.cardsUnder.filter((underCard) => underCard.gameCardId !== card.raidedCard);
}
