import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { AbilityTimingSchema } from '../abilities';
import { EffectDurationSchema } from './duration';
import {
  EffectTargetSchema,
  NonCausalEffectTargetSchema,
  rejectCausalSourceInteraction,
} from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, ResultCountModeSchema } from './base';

type GainAbilityActionSchemaDependencies<
  TCardAbilitySchema extends z.ZodType,
  TGrantedAbilityValueSchema extends z.ZodType,
> = {
  CardAbilitySchema: TCardAbilitySchema;
  GrantedAbilityValueSchema: TGrantedAbilityValueSchema;
};

export function createGainAbilityActionSchema<
  TCardAbilitySchema extends z.ZodType,
  TGrantedAbilityValueSchema extends z.ZodType,
>({
  CardAbilitySchema,
  GrantedAbilityValueSchema,
}: GainAbilityActionSchemaDependencies<TCardAbilitySchema, TGrantedAbilityValueSchema>) {
  return rejectCausalSourceInteraction(
    shapedObject({
      ...CanonicalActionBaseShape,
      type: z.literal('gainAbility'),
      target: EffectTargetSchema.optional(),
      resultKey: z.string().trim().min(1).optional(),
      // `grantedAbility.actions` can itself contain `gainAbility`. Keep this
      // mutually recursive edge lazy so Zod, rather than a parallel TypeScript
      // model, owns the recursive action graph.
      grantedAbility: z
        .lazy(() => z.union([CardAbilitySchema, GrantedAbilityValueSchema]))
        .optional(),
      deriveFromSource: z
        .object({
          target: NonCausalEffectTargetSchema,
          abilityTiming: AbilityTimingSchema.optional(),
          costIncludes: z
            .object({
              ap: z.number().optional(),
            })
            .strict()
            .optional(),
        })
        .strict()
        .optional(),
      duration: EffectDurationSchema.optional(),
      resultCountMode: ResultCountModeSchema.optional(),
      restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
    }),
  );
}
