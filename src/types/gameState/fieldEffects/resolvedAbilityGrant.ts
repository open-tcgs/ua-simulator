import { z } from 'zod';
import { EffectDurationSchema } from '../../actions/duration';
import { CardAbilitySchema } from '../../actions/schemas';

export const ResolvedAbilityGrantSchema = z.object({
  type: z.literal('resolvedAbilityGrant'),
  targetCardId: z.string(),
  sourceCardId: z.string(),
  sourceAbilityId: z.string().optional(),
  playerId: z.string(),
  duration: EffectDurationSchema.optional(),
  ability: CardAbilitySchema.refine(
    (ability) => ability.duration === undefined,
    'Grant duration belongs on the effect record',
  ),
});

export type ResolvedAbilityGrant = z.infer<typeof ResolvedAbilityGrantSchema>;
