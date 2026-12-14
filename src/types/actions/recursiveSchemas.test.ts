import { describe, expect, expectTypeOf, it } from 'vitest';
import type { EffectAction } from './publicTypes';
import { CardAbilitySchema, EffectActionSchema } from './schemas';

type IsUnknown<T> = unknown extends T ? ([keyof T] extends [never] ? true : false) : false;
type LegacyGainEnergyAction = { type: 'gainEnergyGeneration'; value: number };

describe('recursive canonical action schemas', () => {
  it('accepts recursive no-valid-choice continuations on abilities and choices', () => {
    const ability = CardAbilitySchema.parse({
      id: 'recursive-choice-continuation',
      timing: 'onPlayed',
      actions: [],
      noValidChoiceContinuation: {
        id: 'later-branch',
        description: 'Later branch',
        actions: [],
      },
      choices: [
        {
          id: 'nested-branch',
          description: 'Nested branch',
          actions: [],
          noValidChoiceContinuation: {
            id: 'later-branch',
            description: 'Later branch',
            actions: [],
          },
        },
      ],
    });

    expect(ability.noValidChoiceContinuation?.id).toBe('later-branch');
    expect(ability.choices?.[0]?.noValidChoiceContinuation?.id).toBe('later-branch');
  });

  it('preserves the concrete action union through nested granted abilities', () => {
    const ability = CardAbilitySchema.parse({
      id: 'recursive-canonical-action',
      timing: 'onPlayed',
      actions: [
        {
          type: 'gainAbility',
          target: 'self',
          grantedAbility: {
            id: 'nested-draw',
            timing: 'onPlayed',
            actions: [{ type: 'draw', count: 1 }],
          },
        },
      ],
    });

    expectTypeOf(ability.actions[0]).toEqualTypeOf<EffectAction>();
    expect(ability.actions[0]).toMatchObject({ type: 'gainAbility' });
  });

  it('rejects a legacy flat action at canonical ingress', () => {
    expect(
      EffectActionSchema.safeParse({
        type: 'gainEnergyGeneration',
        value: 1,
      }).success,
    ).toBe(false);
  });

  it('accepts canonical action shapes', () => {
    expect(EffectActionSchema.safeParse({ type: 'gainEnergyGeneration', amount: 1 }).success).toBe(
      true,
    );
  });

  it('does not expose unknown or legacy-shaped public actions', () => {
    expectTypeOf<IsUnknown<EffectAction>>().toEqualTypeOf<false>();
    expectTypeOf<LegacyGainEnergyAction>().not.toMatchTypeOf<EffectAction>();
  });
});
