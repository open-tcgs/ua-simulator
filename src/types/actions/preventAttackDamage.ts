import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const PreventAttackDamageActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventAttackDamage'),
  target: z.literal('self'),
  duration: z.literal('thisAttack'),
});
export type PreventAttackDamageAction = z.infer<typeof PreventAttackDamageActionSchema>;
