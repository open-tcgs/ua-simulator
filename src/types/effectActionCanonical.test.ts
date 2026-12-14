import { describe, expect, it } from 'vitest';
import { CanonicalEffectActionSchema } from './actions';

describe('EffectActionCanonicalSchema', () => {
  it('accepts canonical named action fields', () => {
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'switchState',
        target: 'choice',
        state: 'active',
      }).success,
    ).toBe(true);
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'gainAbility',
        target: 'choice',
        grantedAbility: {
          id: 'granted-draw',
          timing: 'onAttackEnd',
          actions: [{ type: 'draw', count: 1 }],
        },
      }).success,
    ).toBe(true);
  });

  it('rejects non-canonical action shapes', () => {
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'switchState',
        target: 'choice',
        value: 'active',
      }).success,
    ).toBe(false);
  });
});
