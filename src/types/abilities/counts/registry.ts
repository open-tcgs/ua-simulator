import { z } from 'zod';

export const DYNAMIC_SHARED_COUNT_SOURCES = [
  'removalCount',
  'sidelineCount',
  'energyCount',
  'handCount',
  'fieldCount',
  'lastActionResultCount',
  'highestFieldBp',
] as const;

export const DYNAMIC_COUNT_SOURCES = [
  ...DYNAMIC_SHARED_COUNT_SOURCES,
  'historyCheck',
  'playedCardHistory',
  'savedResultCount',
  'cardsDrawnThisTurn',
  'apCount',
  'sourceLineMovesThisTurn',
] as const;

export const DynamicSharedCountSourceSchema = z.enum(DYNAMIC_SHARED_COUNT_SOURCES);
export const DynamicCountSourceSchema = z.enum(DYNAMIC_COUNT_SOURCES);

export type DynamicSharedCountSource = z.infer<typeof DynamicSharedCountSourceSchema>;
export type DynamicCountSource = z.infer<typeof DynamicCountSourceSchema>;
