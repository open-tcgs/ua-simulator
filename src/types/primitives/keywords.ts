import { z } from 'zod';
import { ActionZonesSchema } from './concepts';

export const KeywordSchema = z.enum([
  'step',
  'snipe',
  'doubleAttack',
  'doubleBlock',
  'impact',
  'impact+',
  'damageX',
  'damage+',
  'nullifyImpact',
  'forceBlock',
  'mustBlockIfAble',
  'mustAttackIfAble',
  'cantBeBlockedBpMax',
  'cantBeBlockedBpMin',
  'cantBeBlockedEnergyMin',
  'attackFromEnergyLine',
  'immobile',
  'cantBeRaided',
  'raid',
]);

export type Keyword = z.infer<typeof KeywordSchema>;

export const KeywordEntrySchema = z.object({
  name: KeywordSchema,
  value: z.number(),
  // Runtime action grants survive refreshes of same-named conditional passives.
  grantedValue: z.number().optional(),
  duration: z.enum(['turn', 'attack', 'permanent', 'untilStartOfNextTurn']).optional(),
  sourcePlayerId: z.string().optional(),
  baseValue: z.number().optional(),
  actionIndex: z.number().optional(),
  destinationZoneAfterPlay: ActionZonesSchema.optional(),
  steppedRaidTargets: z.array(z.string()).optional(),
  onlySteppedRaid: z.boolean().optional(),
  steppedRaidTargetNotRaidedThisTurn: z.boolean().optional(),
  raidPrerequisites: z.array(z.any()).optional(),
});

export type KeywordEntry = z.infer<typeof KeywordEntrySchema>;

//NOTE: DO NOT MODIFY THIS, IF YOU DO YOU WILL CAUSE YOURSELF PAIN
export const PartialKeywordSchema = z
  .object({
    step: KeywordEntrySchema,
    snipe: KeywordEntrySchema,
    doubleAttack: KeywordEntrySchema,
    doubleBlock: KeywordEntrySchema,
    impact: KeywordEntrySchema,
    'impact+': KeywordEntrySchema,
    damageX: KeywordEntrySchema,
    'damage+': KeywordEntrySchema,
    nullifyImpact: KeywordEntrySchema,
    forceBlock: KeywordEntrySchema,
    mustBlockIfAble: KeywordEntrySchema,
    mustAttackIfAble: KeywordEntrySchema,
    cantBeBlockedBpMax: KeywordEntrySchema,
    cantBeBlockedBpMin: KeywordEntrySchema,
    cantBeBlockedEnergyMin: KeywordEntrySchema,
    attackFromEnergyLine: KeywordEntrySchema,
    immobile: KeywordEntrySchema,
    cantBeRaided: KeywordEntrySchema,
    raid: KeywordEntrySchema,
  })
  .partial();
