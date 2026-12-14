import { z } from 'zod';
import { shapedObject } from '../primitives';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { CanonicalActionBaseShape } from './base';

/** Direct field-to-field Raid; source is the resolving Raided top. */
export const TransferRaidTopActionSchema = shapedObject({
  ...CanonicalActionBaseShape,
  type: z.literal('transferRaidTop'),
  target: z.literal('choice'),
  count: z.literal(1).optional(),
  restrictions: z.lazy(() => CardRestrictionsSchema).optional(),
});
export type TransferRaidTopAction = z.infer<typeof TransferRaidTopActionSchema>;
