import { z } from 'zod';

const EffectRaidSuccessShape = {
  nameLimitKey: z.string().min(1).optional(),
  bpBonus: z.number().optional(),
};

export const EffectRaidOptionsSchema = z.union([
  z.object({ baseTarget: z.enum(['self', 'choice']), ...EffectRaidSuccessShape }).strict(),
  z
    .object({
      baseTarget: z.literal('savedResult'),
      baseResultKey: z.string().trim().min(1),
      ...EffectRaidSuccessShape,
    })
    .strict(),
]);

export const CapturedEffectRaidSchema = z.union([
  z.object({ baseCardId: z.string().min(1), ...EffectRaidSuccessShape }).strict(),
  z.object({ baseTarget: z.literal('choice'), ...EffectRaidSuccessShape }).strict(),
]);

export type CapturedEffectRaid = z.infer<typeof CapturedEffectRaidSchema>;
