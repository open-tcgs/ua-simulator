import type { CardInstanceId } from '../../card';
export interface PendingGameEnd {
  winner: string;
  reason: 'cardEffect' | 'deckDepleted' | 'lifeDepleted';
  sourceCardId?: CardInstanceId;
}
