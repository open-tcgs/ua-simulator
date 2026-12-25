import type { CardInstanceId } from '../card/publicTypes';

/** The location of a card in a particular game state or reducer draft. */
export type CardLocation = Readonly<{
  zone: string;
  playerId: string;
  index: number;
  parentCardId?: CardInstanceId;
}>;
