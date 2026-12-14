import { z } from 'zod';
import { RequiredEnergyProfileSchema } from './requiredEnergyProfile';

/**
 * Optional per-card alternate profile used only when this card is placed from
 * its controller's hand into the sideline by that controller's ability (or
 * ability cost). The printed profile is read from the card itself and is not
 * duplicated here.
 */
export const HandToSidelineRequiredEnergySchema = z
  .object({ alternate: RequiredEnergyProfileSchema })
  .strict();

export type HandToSidelineRequiredEnergy = z.infer<typeof HandToSidelineRequiredEnergySchema>;
