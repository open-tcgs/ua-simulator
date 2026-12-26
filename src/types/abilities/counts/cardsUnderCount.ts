import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';
import { DynamicCountBaseShape } from './base';

export const CardsUnderCountSchema = z.object({
  ...DynamicCountBaseShape,
  source: z.literal('cardsUnderCount'),
  checkProperty: z.literal('triggeringCardPreviousState').optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});

export type CardsUnderCount = z.infer<typeof CardsUnderCountSchema>;
