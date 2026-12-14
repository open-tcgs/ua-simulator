import type { AbilityTiming, CardInstanceId } from '../..';
export interface PublicReveal {
  cardId: CardInstanceId;
  playerId: string;
  timestamp: number;
  batchId?: number;
  sourceCardId?: CardInstanceId;
  reason?: 'lifeDamage' | 'trigger' | 'revealEffect';
  timing?: AbilityTiming;
}
