import { z } from 'zod';

export const CardLabelSnapshotSchema = z
  .object({ name: z.string(), baseRequiredEnergy: z.number() })
  .strict();

export type CardLabelSnapshot = z.infer<typeof CardLabelSnapshotSchema>;
