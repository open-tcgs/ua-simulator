import type { CardInstanceId } from '../../card';

export type PendingPrePlayEvent = {
  cardId: CardInstanceId;
  playerId: string;
  targetZone: 'frontLine' | 'energyLine';
  sourceZone: 'hand' | 'removal';
} & ({ kind: 'targetSelection' } | { kind: 'revealSelection' });
