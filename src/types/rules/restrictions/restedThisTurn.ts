import z from 'zod';

export const RestedThisTurnRestrictionSchema = z.union([
  z.boolean(),
  z
    .object({
      sourceOwner: z.enum(['self', 'opponent']),
      cause: z.literal('ability').optional(),
    })
    .strict(),
]);

export type RestedThisTurnRestriction = z.infer<typeof RestedThisTurnRestrictionSchema>;

export const restedThisTurnRestrictionShape = {
  restedThisTurn: RestedThisTurnRestrictionSchema.optional(),
};
