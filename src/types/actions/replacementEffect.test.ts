import { describe, expect, it } from 'vitest';
import { EffectActionSchema } from './schemas';

const protectedRestrictions = {
  targetField: 'self',
  type: 'character',
  excludeName: 'Ace',
};

describe('sideline replacement effect schemas', () => {
  it('limits cross-card departure payments to the supported cost and replacement', () => {
    const action = {
      type: 'replacementEffect',
      effectType: 'sacrificeInstead',
      restrictions: { name: 'SampleBJ SampleBK', targetField: 'self' },
      departureCauses: ['opponentEvent'],
      replacementCost: { resting: true, placeFromHandToSideline: true, sidelineCount: 2 },
    };
    expect(EffectActionSchema.parse(action)).toEqual(action);
    for (const invalidAction of [
      { ...action, effectType: 'sidelineLifeCardInstead' },
      { ...action, destinationZone: 'hand' },
      { ...action, replacementRestrictions: { zones: ['hand'] } },
      { ...action, replacementCost: { ...action.replacementCost, ap: 1 } },
      { ...action, replacementCost: { ...action.replacementCost, sidelineCount: 0 } },
    ]) {
      expect(EffectActionSchema.safeParse(invalidAction).success).toBe(false);
    }
  });

  it('accepts the closed source-sacrifice branch', () => {
    const result = EffectActionSchema.safeParse({
      type: 'replacementEffect',
      effectType: 'sidelineSourceInstead',
      departureDestinations: ['sidelined'],
      excludeDepartureKinds: ['bpReductionToZero'],
      protectedRestrictions,
      optional: true,
    });

    expect(result.success).toBe(true);
  });

  it('accepts the exact Raid-base branch and its single draw success action', () => {
    const result = EffectActionSchema.safeParse({
      type: 'replacementEffect',
      effectType: 'sidelineRaidBaseInstead',
      departureDestinations: ['sidelined'],
      excludeDepartureKinds: ['bpReductionToZero'],
      protectedRestrictions: { targetField: 'self', type: 'character' },
      optional: true,
      onSuccess: { actions: [{ type: 'draw', count: 1 }] },
    });

    expect(result.success).toBe(true);
  });

  it.each([
    [
      'source branch accepts an extra field',
      {
        type: 'replacementEffect',
        effectType: 'sidelineSourceInstead',
        departureDestinations: ['sidelined'],
        excludeDepartureKinds: ['bpReductionToZero'],
        protectedRestrictions: { targetField: 'self', type: 'character' },
        optional: true,
        onSuccess: { actions: [{ type: 'draw', count: 1 }] },
      },
    ],
    [
      'Raid-base branch accepts the wrong success action',
      {
        type: 'replacementEffect',
        effectType: 'sidelineRaidBaseInstead',
        departureDestinations: ['sidelined'],
        excludeDepartureKinds: ['bpReductionToZero'],
        protectedRestrictions: { targetField: 'self', type: 'character' },
        optional: true,
        onSuccess: { actions: [{ type: 'sideline', target: 'self' }] },
      },
    ],
    [
      'Raid-base branch accepts a non-sideline destination',
      {
        type: 'replacementEffect',
        effectType: 'sidelineRaidBaseInstead',
        departureDestinations: ['hand'],
        excludeDepartureKinds: ['bpReductionToZero'],
        protectedRestrictions: { targetField: 'self', type: 'character' },
        optional: true,
        onSuccess: { actions: [{ type: 'draw', count: 1 }] },
      },
    ],
    [
      'Raid-base branch accepts a legacy departure kind',
      {
        type: 'replacementEffect',
        effectType: 'sidelineRaidBaseInstead',
        departureDestinations: ['sidelined'],
        excludeDepartureKinds: ['battleDefeat'],
        protectedRestrictions: { targetField: 'self', type: 'character' },
        optional: true,
        onSuccess: { actions: [{ type: 'draw', count: 1 }] },
      },
    ],
  ])('%s', (_label, payload) => {
    const result = EffectActionSchema.safeParse(payload);

    expect(result.success).toBe(false);
  });
});
