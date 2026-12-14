import { describe, expect, it } from 'vitest';
import { ReducePlayCostActionSchema } from './reducePlayCost';

describe('ReducePlayCostActionSchema', () => {
  it('accepts one reduction per required energy and rejects conflicting limits', () => {
    const action = { type: 'reducePlayCost', reduction: { ap: 1 }, useLimitPer: 'requiredEnergy' };
    expect(ReducePlayCostActionSchema.parse(action)).toMatchObject(action);
    for (const extra of [
      { useLimit: 1 },
      { useLimitPer: 'apCost' },
      { untilNextPlayOf: { zones: ['hand'] } },
      { duration: 'permanent' },
    ])
      expect(ReducePlayCostActionSchema.safeParse({ ...action, ...extra }).success).toBe(false);
  });
  it('accepts a duration retained by the existing runtime field effect', () => {
    expect(
      ReducePlayCostActionSchema.safeParse({
        type: 'reducePlayCost',
        target: 'self',
        reduction: { ap: 1 },
        duration: 'turn',
      }).success,
    ).toBe(true);
  });

  it('accepts a canonical Raid-only scope', () => {
    expect(
      ReducePlayCostActionSchema.safeParse({
        type: 'reducePlayCost',
        reduction: { energy: 1 },
        appliesTo: ['raid'],
        useLimit: 1,
      }).success,
    ).toBe(true);
  });

  it('accepts the paired ordinary next-play active override', () => {
    expect(
      ReducePlayCostActionSchema.safeParse({
        type: 'reducePlayCost',
        reduction: { ap: 1 },
        restrictions: { name: 'Red', color: ['blue'], zones: ['hand'] },
        untilNextPlayOf: { name: 'Red', color: ['blue'], zones: ['hand'] },
        duration: 'turn',
        playStateOverride: 'active',
      }).success,
    ).toBe(true);
  });

  it('rejects an active override without a finite ordinary next-play match', () => {
    expect(
      ReducePlayCostActionSchema.safeParse({
        type: 'reducePlayCost',
        reduction: { ap: 1 },
        playStateOverride: 'active',
      }).success,
    ).toBe(false);
    expect(
      ReducePlayCostActionSchema.safeParse({
        type: 'reducePlayCost',
        reduction: { ap: 1 },
        untilNextPlayOf: { name: 'Red' },
        appliesTo: ['raid'],
        duration: 'permanent',
        playStateOverride: 'active',
      }).success,
    ).toBe(false);
  });
});
