import { z } from 'zod';
import { RequiredEnergyProfileSchema } from '../card/requiredEnergyProfile';

export const RevealedRequiredEnergySchema = z
  .object({
    sourceZone: z.literal('hand'),
    sourceOwner: z.literal('self'),
    profiles: z.array(RequiredEnergyProfileSchema).min(1),
  })
  .strict();
export type RevealedRequiredEnergy = z.infer<typeof RevealedRequiredEnergySchema>;
