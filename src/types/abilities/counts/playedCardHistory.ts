import { z } from 'zod';
import { CardTypeSchema } from '../../card/properties';
import { DynamicCountBaseShape } from './base';

export const PlayedCardHistoryCountSchema = z
  .object({
    ...DynamicCountBaseShape,
    source: z.literal('playedCardHistory'),
    cardType: CardTypeSchema,
    excludeSourcePlay: z.boolean().optional(),
  })
  .strict();

export type PlayedCardHistoryCount = z.infer<typeof PlayedCardHistoryCountSchema>;
