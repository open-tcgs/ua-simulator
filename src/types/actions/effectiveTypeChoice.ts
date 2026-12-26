import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const EffectiveTypeChoiceKeySchema = z.string().trim().min(1);
export const EffectiveTypeUseSchema = z.enum(['playHistory', 'playCost']);
export type EffectiveTypeUse = z.infer<typeof EffectiveTypeUseSchema>;

export const SetEffectiveTypeChoiceActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('setEffectiveTypeChoice'),
  choiceKey: EffectiveTypeChoiceKeySchema,
  use: EffectiveTypeUseSchema,
  enabled: z.boolean(),
});
export type SetEffectiveTypeChoiceAction = z.infer<typeof SetEffectiveTypeChoiceActionSchema>;
