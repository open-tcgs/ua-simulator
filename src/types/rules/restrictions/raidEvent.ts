import { z } from 'zod';

/** Identity predicates, not loose name searches across a stack or sideline. */
export const raidEventRestrictionShape = {
  raidBaseName: z.string().min(1).optional(),
  fromTriggeringDeparture: z
    .union([z.literal(true), z.literal('bottom'), z.literal('raidBase')])
    .optional(),
};

export type RaidEventRestrictions = {
  [K in keyof typeof raidEventRestrictionShape]?: z.infer<(typeof raidEventRestrictionShape)[K]>;
};
