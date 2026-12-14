import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const ChooseScalarActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('chooseScalar'),
  resultKey: z.string().min(1),
  min: z.number().optional(),
  max: z.number().optional(),
  options: z.array(z.number()).min(1).optional(),
});

export type ChooseScalarAction = z.infer<typeof ChooseScalarActionSchema>;
