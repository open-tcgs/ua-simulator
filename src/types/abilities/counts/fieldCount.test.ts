import { expect, it } from 'vitest';
// Loading field counts first also loads restrictions, which refer back to dynamic counts.
import { FieldCountSchema } from './fieldCount';
import { DynamicCountSchema } from './schema';

it('resolves the field count variant when its schema is imported first', () => {
  const count = FieldCountSchema.parse({
    source: 'fieldCount',
    baseValue: 0,
    perCount: 1,
    restrictions: { affinity: 'Sample' },
  });
  expect(DynamicCountSchema.parse(count)).toEqual(count);
});
