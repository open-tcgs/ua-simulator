import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities/timing';

export const ZoneChangeCauseCategorySchema = z.enum(['battle', 'ability', 'cost', 'rule']);
export type ZoneChangeCauseCategory = z.infer<typeof ZoneChangeCauseCategorySchema>;

export const ZoneChangeCauseKindSchema = z.enum([
  'battleDefeat',
  'directSideline',
  'bpReductionToZero',
  'paidCost',
  'normalPlayCleanup',
]);
export type ZoneChangeCauseKind = z.infer<typeof ZoneChangeCauseKindSchema>;

export const ZoneChangeCauseSchema = z
  .object({
    category: ZoneChangeCauseCategorySchema,
    kind: ZoneChangeCauseKindSchema.optional(),
    timing: AbilityTimingSchema.optional(),
    sourceCardId: z.string().optional(),
    // The controller that resolved the ability which caused this movement.
    // This is intentionally recorded at resolution time: a source card may
    // leave the field before a replacement needs to inspect its ownership.
    sourcePlayerId: z.string().optional(),
    sourceAbilityId: z.string().optional(),
    movementBatchId: z.string().optional(),
    battleResult: z.enum(['win', 'loss', 'notBlocked']).optional(),
    attackerCardId: z.string().optional(),
    blockerCardId: z.string().optional(),
  })
  .strict();
export type ZoneChangeCause = z.infer<typeof ZoneChangeCauseSchema>;

export const ZoneChangeCauseMatchSchema = z.union([
  z
    .object({
      category: ZoneChangeCauseCategorySchema.optional(),
      kind: ZoneChangeCauseKindSchema.optional(),
      timing: AbilityTimingSchema.optional(),
    })
    .strict(),
  z
    .object({
      anyOf: z
        .array(
          z
            .object({
              category: ZoneChangeCauseCategorySchema.optional(),
              kind: ZoneChangeCauseKindSchema.optional(),
              timing: AbilityTimingSchema.optional(),
            })
            .strict(),
        )
        .min(1),
    })
    .strict(),
]);
export type ZoneChangeCauseMatch = z.infer<typeof ZoneChangeCauseMatchSchema>;
