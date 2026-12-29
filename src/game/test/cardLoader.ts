import type { Card } from '@core-types';

export interface ICardLoader {
  loadCard(cardNumber: string): Partial<Card>;
}

export class SyntheticCardLoader implements ICardLoader {
  loadCard(cardNumber: string): Partial<Card> {
    return { cardNumber };
  }
}
