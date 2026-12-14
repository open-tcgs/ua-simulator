import { z } from 'zod';
import { CardTypeSchema } from '../card/properties';
import { EffectDurationSchema } from './duration';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const PreventHandPlayActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('preventHandPlay'),
  duration: EffectDurationSchema.optional(),
  cardType: CardTypeSchema.optional(),
});

export type PreventHandPlayAction = z.infer<typeof PreventHandPlayActionSchema>;
