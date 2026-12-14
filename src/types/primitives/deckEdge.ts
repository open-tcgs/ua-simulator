import { z } from 'zod';

export const DeckEdgeSchema = z.enum(['top', 'bottom']);
export type DeckEdge = z.infer<typeof DeckEdgeSchema>;
