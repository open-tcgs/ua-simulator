import { z, CardColorSchema } from './shared';

export const colorRestrictionShape = {
  color: z.array(CardColorSchema).optional(),
};
