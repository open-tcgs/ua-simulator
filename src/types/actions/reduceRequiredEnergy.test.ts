import { describe, expect, it } from 'vitest';
import { ReduceRequiredEnergyActionSchema } from './reduceRequiredEnergy';

describe('ReduceRequiredEnergyActionSchema', () => {
  it('accepts canonical conditional values used by the passive energy evaluator', () => {
    expect(
      ReduceRequiredEnergyActionSchema.safeParse({
        type: 'reduceRequiredEnergy',
        target: 'self',
        amount: 0,
        conditionalValue: [
          {
            value: -1,
            conditions: [{ type: 'zoneCheck', value: 'frontLine' }],
          },
        ],
      }).success,
    ).toBe(true);
  });
});
