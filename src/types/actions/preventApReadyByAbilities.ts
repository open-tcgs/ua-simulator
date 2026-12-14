import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const PreventApReadyByAbilitiesActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventApReadyByAbilities'),
  duration: z.literal('turn'),
});
export type PreventApReadyByAbilitiesAction = z.infer<typeof PreventApReadyByAbilitiesActionSchema>;
