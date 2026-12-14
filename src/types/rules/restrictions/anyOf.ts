import { z } from './shared';
export function createAnyOfRestrictionShape<T>(schema: z.ZodType<T>) {
  return { anyOf: z.array(z.lazy(() => schema)).optional() };
}
