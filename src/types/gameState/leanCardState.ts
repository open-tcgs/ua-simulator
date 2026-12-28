import { z } from 'zod';
import { CardInstanceRuntimeFieldsSchema } from '../card/schemas';
import type { CardLocation, CardRegistryGameState } from './cardRegistry';

const cardsUnder = z.array(z.string().nullable()).optional();
const LeanCardSchema: z.ZodObject<
  typeof CardInstanceRuntimeFieldsSchema.shape & { cardsUnder: typeof cardsUnder }
> = CardInstanceRuntimeFieldsSchema.extend({ cardsUnder });

export type LeanCard = z.infer<typeof LeanCardSchema>;
export { LeanCardSchema };

export interface LeanCardEntry {
  card: LeanCard;
  location: CardLocation;
}

/** Card definitions are supplied by the caller, outside authoritative state. */
export type LeanCardState = Omit<
  CardRegistryGameState,
  'cardRegistryVersion' | 'cardsById' | 'cardCopies' | 'activeResolution'
> & {
  leanCardStateVersion: 1;
  cardsById: Record<string, LeanCardEntry>;
  activeResolution?: Omit<NonNullable<CardRegistryGameState['activeResolution']>, 'deckWindows'>;
};
