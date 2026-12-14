import { z } from 'zod';
import { PlayEntryStateShape } from '../../actions/setPlayEntryState';

export const PlayEntryStateFieldEffectSchema = z.object({
  type: z.literal('playEntryState'),
  sourceCardId: z.string(),
  playerId: z.string(),
  ...PlayEntryStateShape,
});
