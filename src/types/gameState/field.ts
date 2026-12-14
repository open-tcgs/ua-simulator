import { ApCardSchema } from '../card';
import type { CardInstance } from '../card';
import { z } from 'zod';

export const FieldSchema = z.object({
  frontLine: z.custom<CardInstance[]>(),
  energyLine: z.custom<CardInstance[]>(),
  apLine: z.array(ApCardSchema),
  hand: z.custom<CardInstance[]>(),
  deck: z.custom<CardInstance[]>(),
  life: z.custom<CardInstance[]>(),
  sidelined: z.custom<CardInstance[]>(),
  removal: z.custom<CardInstance[]>(),
  energyAvailable: z.number(),
  apAvailable: z.number(),
  sleeveUrl: z.string().optional(),
});

export type Field = z.infer<typeof FieldSchema>;

export const FieldZoneSchema = z.enum([
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'sidelined',
  'life',
  'removal',
]);

export type FieldZone = z.infer<typeof FieldZoneSchema>;
