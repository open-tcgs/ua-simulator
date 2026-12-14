import { z } from 'zod';
import { CardColorSchema } from './properties';

export const RequiredEnergyProfileSchema = z
  .object({ requiredEnergy: z.number().nonnegative(), color: CardColorSchema })
  .strict();
export type RequiredEnergyProfile = z.infer<typeof RequiredEnergyProfileSchema>;
