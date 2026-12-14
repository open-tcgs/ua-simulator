import { expect, it } from 'vitest';
import { createTestApCard, createTestField } from '../../test/factories';
import { payPlayAp } from './payPlayAp';

it('preserves every AP card when a prospective debit cannot be paid in full', () => {
  const field = createTestField({
    apAvailable: 1,
    apLine: [createTestApCard(), createTestApCard({ isUsed: true })],
  });
  expect(payPlayAp(field, 2)).toBe(false);
  expect(field.apLine.map(({ isUsed }) => isUsed)).toEqual([false, true]);
  expect(payPlayAp(field, 1)).toBe(true);
  expect(field.apLine.map(({ isUsed }) => isUsed)).toEqual([true, true]);
});
