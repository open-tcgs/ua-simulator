import { z } from 'zod';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape, SavedResultTargetShape } from './base';

const ResultKeySchema = z.string().min(1).optional();

export const SwitchStateActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  ...SavedResultTargetShape,
  type: z.literal('switchState'),
  target: z.union([NonCausalEffectTargetSchema, TriggeringCardActionTargetSchema]),
  state: z.enum(['active', 'resting', 'freeze']),
  count: z.number().optional(),
  saveRestedAs: ResultKeySchema,
  affinityResultKey: ResultKeySchema,
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
})
  .refine(
    (a) =>
      !a.saveRestedAs ||
      (a.state === 'resting' && !a.affinityResultKey && a.restrictions?.name !== 'AP'),
    { message: 'Only card rest actions can snapshot rested BP' },
  )
  .refine(
    (action) =>
      !action.affinityResultKey ||
      (action.target === 'all' && action.state === 'resting' && !action.restrictions?.affinity),
    { message: 'A declared affinity requires all-target resting without a fixed affinity' },
  );

export type SwitchStateAction = z.infer<typeof SwitchStateActionSchema>;
