import { describe, expect, it } from 'vitest';
import { ModifyBPActionSchema } from './modifyBP';

describe('ModifyBPActionSchema', () => {
  it('accepts action-level optional selection bounds', () => {
    expect(
      ModifyBPActionSchema.safeParse({
        type: 'modifyBP',
        target: 'choice',
        amount: 1000,
        minSelection: 0,
        maxSelection: 1,
        restrictions: { zones: ['frontLine'] },
      }).success,
    ).toBe(true);
  });
});
