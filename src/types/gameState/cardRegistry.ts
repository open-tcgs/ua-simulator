import { z } from 'zod';
import type { CardInstance } from '../card/publicTypes';
import { FieldSchema, FieldZoneSchema } from './field';
import type { GameState } from './state';

const CardIdsSchema = z.array(z.string().nullable());

type CardIds = z.infer<typeof CardIdsSchema>;
const RegistryFieldSchema = FieldSchema.extend({
  frontLine: CardIdsSchema,
  energyLine: CardIdsSchema,
  hand: CardIdsSchema,
  deck: CardIdsSchema,
  life: CardIdsSchema,
  sidelined: CardIdsSchema,
  removal: CardIdsSchema,
});

const CardLocationSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('field'), playerId: z.enum(['0', '1']), zone: FieldZoneSchema }),
  z.object({ kind: z.literal('resolution') }),
  z.object({
    kind: z.literal('deckWindow'),
    windowId: z.string(),
    bucket: z.enum(['cards', 'selectedCards']),
  }),
  z.object({ kind: z.literal('attached'), parentId: z.string() }),
]);

const RegistryCardSchema = z.object({
  card: z.custom<Omit<CardInstance, 'cardsUnder'> & { cardsUnder?: CardIds }>(),
  location: CardLocationSchema,
});

const RegistryFieldsSchema = z.object({
  cardRegistryVersion: z.literal(1),
  playerField: RegistryFieldSchema,
  playerTwoField: RegistryFieldSchema,
  resolution: CardIdsSchema,
  cardsById: z.record(z.string(), RegistryCardSchema),
  // Legacy states can contain multiple versions of a card, such as a
  // deck-window selection already placed in hand. Preserve those occurrences.
  cardCopies: z.record(z.string(), RegistryCardSchema).optional(),
});

type ActiveResolution = NonNullable<GameState['activeResolution']>;
type DeckWindow = NonNullable<ActiveResolution['deckWindows']>[string];

const RegistryDeckWindowSchema = z.object({
  cards: CardIdsSchema,
  selectedCards: CardIdsSchema,
});

type RegistryDeckWindow = Omit<DeckWindow, keyof z.infer<typeof RegistryDeckWindowSchema>> &
  z.infer<typeof RegistryDeckWindowSchema>;
type RegistryActiveResolution = Omit<ActiveResolution, 'deckWindows'> & {
  deckWindows?: Record<string, RegistryDeckWindow>;
};

export type RegistryCard = z.infer<typeof RegistryCardSchema>;
export type CardLocation = z.infer<typeof CardLocationSchema>;
export type CardRegistryGameState = Omit<
  GameState,
  keyof z.infer<typeof RegistryFieldsSchema> | 'activeResolution'
> &
  z.infer<typeof RegistryFieldsSchema> & { activeResolution?: RegistryActiveResolution };
