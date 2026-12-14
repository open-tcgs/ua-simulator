import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { TriggerTypeSchema } from '../abilities/triggerType';
import { CardTypeSchema, IntrinsicColorIdentitySchema } from '../card/properties';
import { RequiredEnergyProfileSchema } from '../card/requiredEnergyProfile';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { RaidKeywordSchema } from '../card/schema';

export const RevealCauseSchema = z
  .object({
    batchId: z.number().int().nonnegative(),
    sourceCardId: z.string().optional(),
    sourcePlayerId: z.string().optional(),
  })
  .strict();
export type RevealCause = z.infer<typeof RevealCauseSchema>;

export const RevealedCardReferenceSchema = z
  .object({
    cardId: z.string(),
    batchId: z.number().int().nonnegative(),
    ownerId: z.string(),
    sourceZone: z.string(),
    sourcePlayerId: z.string().optional(),
    requiredEnergyProfiles: z.array(RequiredEnergyProfileSchema).min(1),
  })
  .strict();
export type RevealedCardReference = z.infer<typeof RevealedCardReferenceSchema>;

// Only printed, publicly revealed face data may survive the temporary window.
export const DeckWindowRevealSchema = z
  .object({
    lookId: z.string(),
    randomChooserId: z.string().optional(),
    card: z
      .object({ cardNumber: z.string(), name: z.string(), imageSrc: z.string().optional() })
      .strict(),
  })
  .strict();
export type DeckWindowReveal = z.infer<typeof DeckWindowRevealSchema>;

export const RevealCardSnapshotSchema = z
  .object({
    cardNumber: z.string(),
    name: z.string(),
    effectiveName: z.string().optional(),
    baseBp: z.number().optional(),
    effectiveBp: z.number().optional(),
    baseRequiredEnergy: z.number(),
    effectiveRequiredEnergy: z.number().optional(),
    apCost: z.number(),
    type: CardTypeSchema,
    color: z.string(),
    intrinsicColorIdentity: IntrinsicColorIdentitySchema.optional(),
    affinities: z.string().optional(),
    raidMetadata: z.enum(['printed', 'nonRaid']).optional(),
    // Printed Raid identity is captured because the live card may leave its
    // zone before a history condition evaluates it.
    raidTargets: z.array(z.string()).optional(),
    steppedRaidTargets: z.array(z.string()).optional(),
    raidTargetRestrictions: z.array(CardRestrictionsSchema).optional(),
    printedRaid: RaidKeywordSchema.optional(),
  })
  .strict();
export type RevealCardSnapshot = z.infer<typeof RevealCardSnapshotSchema>;

export const RevealEventSchema = z
  .object({
    type: z.literal('reveal'),
    cardId: z.string(),
    playerId: z.string(),
    batchId: z.number().int().nonnegative().optional(),
    sourceCardId: z.string().optional(),
    reason: z.enum(['lifeDamage', 'trigger', 'revealEffect']).optional(),
    lifeTriggerTypes: z.array(TriggerTypeSchema).optional(),
    timing: AbilityTimingSchema.optional(),
    deckWindow: DeckWindowRevealSchema.optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    cardSnapshot: RevealCardSnapshotSchema.optional(),
  })
  .strict();

export type RevealEvent = z.infer<typeof RevealEventSchema>;
