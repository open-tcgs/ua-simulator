import { describe, expect, it } from 'vitest';
import { PlayCostReductionFieldEffectSchema } from './playCostReduction';

describe('PlayCostReductionFieldEffectSchema', () => {
  const base = {
    type: 'playCostReduction' as const,
    reduction: { ap: 1 },
    restrictions: { name: 'Red', color: ['blue'], zones: ['hand'] },
    untilNextPlayOf: { name: 'Red', color: ['blue'], zones: ['hand'] },
    sourceCardId: 'source',
    playerId: '0',
    duration: 'turn' as const,
    playStateOverride: 'active' as const,
  };

  it('round trips the printed values spent by a turn discount', () => {
    const effect = {
      ...base,
      untilNextPlayOf: undefined,
      playStateOverride: undefined,
      useLimitPer: 'requiredEnergy',
      usedRequiredEnergy: [0, 12],
    };
    expect(PlayCostReductionFieldEffectSchema.parse(effect)).toMatchObject(effect);
    expect(
      PlayCostReductionFieldEffectSchema.safeParse({ ...effect, useLimitPer: undefined }).success,
    ).toBe(false);
  });
  it('accepts the closed paired ordinary-play effect', () => {
    expect(PlayCostReductionFieldEffectSchema.safeParse(base).success).toBe(true);
  });

  it('rejects missing match, permanent duration, and Raid scope', () => {
    expect(
      PlayCostReductionFieldEffectSchema.safeParse({ ...base, untilNextPlayOf: undefined }).success,
    ).toBe(false);
    expect(
      PlayCostReductionFieldEffectSchema.safeParse({ ...base, duration: 'permanent' }).success,
    ).toBe(false);
    expect(
      PlayCostReductionFieldEffectSchema.safeParse({ ...base, appliesTo: ['raid'] }).success,
    ).toBe(false);
  });
});
