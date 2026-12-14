import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from './schemas';

const base = { id: 'lifecycle-metadata', timing: 'continuous', actions: [] };

describe('closed lifecycle ability metadata', () => {
  it('accepts attack-end confirmation for a cost-free optional ability only', () => {
    const attackEnd = {
      ...base,
      timing: 'onAttackEnd',
      optional: true,
      confirmOptionalBeforeActions: true,
    };
    expect(CardAbilitySchema.safeParse(attackEnd).success).toBe(true);
    expect(CardAbilitySchema.safeParse({ ...attackEnd, timing: 'onPlayed' }).success).toBe(true);
    expect(CardAbilitySchema.safeParse({ ...attackEnd, timing: 'onAttack' }).success).toBe(true);
    for (const overrides of [
      { optional: false },
      { timing: 'activateMain' },
      { cost: { ap: 1 } },
      { optionalFallback: { description: 'Draw one.', actions: [{ type: 'draw', count: 1 }] } },
    ]) {
      expect(CardAbilitySchema.safeParse({ ...attackEnd, ...overrides }).success).toBe(false);
    }
  });

  it('allows pre-action confirmation only for optional cost-free Raid base effects', () => {
    const raidBase = {
      ...base,
      timing: 'whenRaidedOn',
      optional: true,
      confirmOptionalBeforeActions: true,
    };
    expect(CardAbilitySchema.safeParse(raidBase).success).toBe(true);
    expect(CardAbilitySchema.safeParse({ ...raidBase, optional: false }).success).toBe(false);
    expect(CardAbilitySchema.safeParse({ ...raidBase, cost: { ap: 1 } }).success).toBe(false);
  });

  it('accepts an optional continuous end-phase ready decision', () => {
    expect(CardAbilitySchema.safeParse({ ...base, optionalReadyAtEndPhase: true }).success).toBe(
      true,
    );
  });

  it('accepts only the supported damage packet replacement', () => {
    expect(
      CardAbilitySchema.safeParse({
        ...base,
        damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
      }).success,
    ).toBe(true);
  });

  it.each(['onPlayed', 'onTrigger', 'activateMain'])(
    'rejects lifecycle metadata at %s timing',
    (timing) => {
      expect(
        CardAbilitySchema.safeParse({ ...base, timing, optionalReadyAtEndPhase: true }).success,
      ).toBe(false);
      expect(
        CardAbilitySchema.safeParse({
          ...base,
          timing,
          damageReplacement: { minimum: 2, replacementCount: 1, optional: true },
        }).success,
      ).toBe(false);
    },
  );

  it.each([
    { minimum: 1, replacementCount: 1, optional: true },
    { minimum: 2, replacementCount: 2, optional: true },
    { minimum: 2, replacementCount: 1, optional: false },
    { minimum: 2, replacementCount: 1, optional: true, unmodeled: true },
  ])('rejects unsupported packet metadata %#', (damageReplacement) => {
    expect(CardAbilitySchema.safeParse({ ...base, damageReplacement }).success).toBe(false);
  });

  it('rejects false optional ready metadata', () => {
    expect(CardAbilitySchema.safeParse({ ...base, optionalReadyAtEndPhase: false }).success).toBe(
      false,
    );
  });
});
