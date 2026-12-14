import { z } from 'zod';
import { DynamicCountBaseShape } from './base';

export const CardsDrawnThisTurnCountSchema = z.strictObject({
  ...DynamicCountBaseShape,
  source: z.literal('cardsDrawnThisTurn'),
  targetField: z.enum(['self', 'opponent', 'any']).optional(),
});

export type CardsDrawnThisTurnCount = z.infer<typeof CardsDrawnThisTurnCountSchema>;
