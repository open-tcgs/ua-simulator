import { z } from 'zod';
import { EffectDurationSchema } from './duration';
import { NonCausalEffectTargetSchema } from './target';
import { shapedObject } from '../primitives';
import { ProtectionRuleSchema } from '../rules/protection';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CanonicalActionBaseShape } from './base';

export const GrantTargetingProtectionActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('grantTargetingProtection'),
  target: NonCausalEffectTargetSchema,
  protections: z.array(ProtectionRuleSchema),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
  duration: EffectDurationSchema.optional(),
  scope: z.literal('playerField').optional(),
}).refine(
  (action) =>
    action.scope !== 'playerField' ||
    (action.target === 'all' &&
      (action.duration === 'turn' || action.duration === 'untilStartOfNextTurn') &&
      action.restrictions !== undefined),
  {
    message:
      'Player-field protection requires all matching field targets and a turn or untilStartOfNextTurn duration',
  },
);

export type GrantTargetingProtectionAction = z.infer<typeof GrantTargetingProtectionActionSchema>;
