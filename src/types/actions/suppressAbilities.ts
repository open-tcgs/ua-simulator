import { z } from 'zod';
import { AbilityTimingSchema } from '../abilities';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

const LIVE_FIELD_SELECTOR_KEYS = new Set(['name', 'type', 'targetField', 'zones']);

export const SuppressAbilitiesActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('suppressAbilities'),
  target: NonCausalEffectTargetSchema,
  targetMode: z.literal('liveField').optional(),
  suppressedTimings: z.array(AbilityTimingSchema).optional(),
  duration: z
    .union([
      EffectDurationSchema,
      z.literal('untilEndOfTargetOwnersNextAttackPhase'),
      z.literal('whileSourceOnField'),
    ])
    .optional(),
  scope: z.enum(['all', 'base']).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
})
  .refine(
    (action) =>
      action.targetMode === undefined ||
      (action.target === 'all' &&
        action.duration === 'turn' &&
        action.suppressedTimings?.length === 1 &&
        action.suppressedTimings[0] === 'duringYourTurn' &&
        (action.restrictions?.targetField === undefined ||
          action.restrictions.targetField === 'self') &&
        (action.restrictions?.zones ?? []).every(
          (zone) => zone === 'frontLine' || zone === 'energyLine',
        )),
    {
      message:
        'liveField requires all targets on the acting player’s field, turn duration, and the During Your Turn timing',
      path: ['targetMode'],
    },
  )
  .refine(
    (action) =>
      action.targetMode === undefined ||
      Object.keys(action.restrictions ?? {}).every((key) => LIVE_FIELD_SELECTOR_KEYS.has(key)),
    {
      message: 'liveField restrictions support only name, type, targetField, and zones',
      path: ['restrictions'],
    },
  );

export type SuppressAbilitiesAction = z.infer<typeof SuppressAbilitiesActionSchema>;
