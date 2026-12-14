import { z } from 'zod';
import { CardVisibilitySchema } from '../card/visibility';
import { SidelinedCardSnapshotSchema } from './sidelined';

export const UnderCardMovementSchema = z
  .object({
    cardId: z.string(),
    hostCardId: z.string(),
    hostOwnerId: z.string(),
    hostZone: z.string(),
    hostCardSnapshot: SidelinedCardSnapshotSchema.optional(),
    previousVisibility: CardVisibilitySchema,
    from: z.literal('under'),
    to: z.string(),
    destinationOwnerId: z.string(),
  })
  .strict();
export type UnderCardMovement = z.infer<typeof UnderCardMovementSchema>;
