import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CanonicalActionBaseShape } from './base';

export const DeclareAffinityActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('declareAffinity'),
  resultKey: z.string().min(1),
  tokenContains: z.string().trim().min(1),
});

export type DeclareAffinityAction = z.infer<typeof DeclareAffinityActionSchema>;
