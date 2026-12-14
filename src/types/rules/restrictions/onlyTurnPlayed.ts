import z from 'zod';

export const onlyTurnPlayedRestrictionShape = {
  onlyTurnPlayed: z.boolean().optional(),
};
