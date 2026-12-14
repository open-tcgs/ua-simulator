import z from 'zod';
import { CardLanguageSchema, CardRaritySchema } from './properties';

export const ApCardSchema = z.object({
  type: z.literal('AP').optional(),
  name: z.string(),
  rarity: CardRaritySchema,
  effect: z.string(),
  isAvailable: z.boolean(),
  isUsed: z.boolean(),
  imageSrc: z.string().optional(),
  cardNumber: z.string(),
  alternateCardNumbers: z.array(z.string()).optional(),
  language: CardLanguageSchema.optional(),
  series: z.string().optional(),
});

export type ApCard = z.infer<typeof ApCardSchema>;

export const isApCard = (card: unknown): card is ApCard => {
  return ApCardSchema.safeParse(card).success;
};
