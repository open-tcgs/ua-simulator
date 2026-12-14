import z from 'zod';

export const CardVisibilitySchema = z.enum(['public', 'private', 'hidden']);
export type CardVisibility = z.infer<typeof CardVisibilitySchema>;
