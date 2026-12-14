import { z } from 'zod';
import { CardColorSchema, CardTypeSchema } from '../../card/properties';
import { CardVisibilitySchema } from '../../card/visibility';

const AggregateNamePatternSchema = z.union([
  z.string(),
  z.object({ type: z.literal('exact'), value: z.string() }).strict(),
  z.object({ type: z.literal('regex'), value: z.string() }).strict(),
]);

export const AggregateCardRestrictionsSchema = z
  .object({
    color: z.array(CardColorSchema).optional(),
    type: CardTypeSchema.optional(),
    name: z.union([AggregateNamePatternSchema, z.array(AggregateNamePatternSchema)]).optional(),
    affinity: z.string().optional(),
    notAffinity: z.string().optional(),
    cardNumber: z.union([z.string(), z.array(z.string())]).optional(),
    visibility: CardVisibilitySchema.optional(),
  })
  .strict();

export type AggregateCardRestrictions = z.infer<typeof AggregateCardRestrictionsSchema>;
