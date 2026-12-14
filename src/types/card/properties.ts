import z from 'zod';

export const CardColorSchema = z.enum(['yellow', 'green', 'purple', 'red', 'blue']);
export type CardColor = z.infer<typeof CardColorSchema>;

export const CardRaritySchema = z.enum(['C', 'U', 'R', 'SR', 'UR', 'SP', 'AP']);
export type CardRarity = z.infer<typeof CardRaritySchema>;

export const CardTypeSchema = z.enum(['character', 'event', 'site', 'AP']);
export type CardType = z.infer<typeof CardTypeSchema>;

export const CardLanguageSchema = z.enum(['en', 'ja', 'zh']);
export type CardLanguage = z.infer<typeof CardLanguageSchema>;

export const IntrinsicColorIdentitySchema = z
  .object({
    colors: z.literal('all'),
    requiredEnergyColors: z.literal('all'),
  })
  .strict();
