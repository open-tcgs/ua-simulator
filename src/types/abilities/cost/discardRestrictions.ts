import { z } from 'zod';
import { CardRestrictionsSchema } from '../../rules/restrictions';

export const DiscardRestrictionsCostShape = {
  discardRestrictions: z.lazy(() => CardRestrictionsSchema).optional(),
};
