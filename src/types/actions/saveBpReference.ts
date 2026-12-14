import { z } from 'zod';
import { CanonicalActionBaseShape } from './base';

export const SaveBpReferenceActionSchema = z
  .object({
    ...CanonicalActionBaseShape,
    type: z.literal('saveBpReference'),
    resultKey: z.string().min(1),
  })
  .strict();
