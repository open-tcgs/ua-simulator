import { z } from 'zod';
import { CardTypeSchema } from '../../card/properties';

export const SavedBpReferenceSchema = z.object({
  cardId: z.string(),
  ownerId: z.string(),
  originalZone: z.string(),
  effectiveType: CardTypeSchema.optional(),
  unmodifiedBp: z.number(),
  resolvedBp: z.number(),
  decidedModifierIds: z.array(z.string()),
  complete: z.boolean(),
});

export type SavedBpReference = z.infer<typeof SavedBpReferenceSchema>;

export const PendingBpReferenceDecisionSchema = z.object({
  resultKey: z.string(),
  actionIndex: z.number().int().nonnegative(),
  modifierId: z.string(),
  modifierSourceCardId: z.string(),
  amount: z.number(),
  playerId: z.string(),
});

export type PendingBpReferenceDecision = z.infer<typeof PendingBpReferenceDecisionSchema>;
