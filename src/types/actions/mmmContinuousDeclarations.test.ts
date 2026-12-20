import { describe, expect, it } from 'vitest';
import { CardAbilitySchema, GrantedAbilityValueSchema } from './schemas';

describe('MMM continuous ability declarations', () => {
  it('accepts virtual zone bonuses and removal play permissions on continuous abilities', () => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'mmm-virtual-zone-bonus',
        timing: 'continuous',
        actions: [],
        virtualZoneCountBonus: {
          targetZone: 'sidelined',
          countedType: 'event',
          amount: 1,
          stackingKey: 'mmm-events',
        },
      }).success,
    ).toBe(true);
    expect(
      CardAbilitySchema.safeParse({
        id: 'mmm-removal-permission',
        timing: 'continuous',
        actions: [],
        playPermission: {
          originZone: 'removal',
          restrictions: { type: 'event' },
        },
      }).success,
    ).toBe(true);
  });

  it('rejects continuous-only declarations on noncontinuous abilities', () => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'invalid-virtual-zone-bonus',
        timing: 'onPlayed',
        actions: [],
        virtualZoneCountBonus: {
          targetZone: 'sidelined',
          countedType: 'event',
          amount: 1,
          stackingKey: 'mmm-events',
        },
      }).success,
    ).toBe(false);
    expect(
      CardAbilitySchema.safeParse({
        id: 'invalid-removal-permission',
        timing: 'activateMain',
        actions: [],
        playPermission: {
          originZone: 'removal',
          restrictions: { type: 'event' },
        },
      }).success,
    ).toBe(false);
  });

  it('accepts HigherBlockAttacker blocking requirements only on continuous abilities', () => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'higherBlockAttacker-blocking-requirement',
        timing: 'continuous',
        actions: [],
        blockingRequirement: { bp: 'higherThanAttacker' },
      }).success,
    ).toBe(true);
    expect(
      CardAbilitySchema.safeParse({
        id: 'invalid-higherBlockAttacker-blocking-requirement',
        timing: 'onPlayed',
        actions: [],
        blockingRequirement: { bp: 'higherThanAttacker' },
      }).success,
    ).toBe(false);
    expect(
      CardAbilitySchema.safeParse({
        id: 'invalid-higherBlockAttacker-blocking-requirement-shape',
        timing: 'continuous',
        actions: [],
        blockingRequirement: { bp: 'atLeastAsHigh' },
      }).success,
    ).toBe(false);
  });

  it('enforces continuous timing for granted blocking requirements too', () => {
    expect(
      GrantedAbilityValueSchema.safeParse({
        id: 'granted-higherBlockAttacker-blocking-requirement',
        timing: 'continuous',
        blockingRequirement: { bp: 'higherThanAttacker' },
      }).success,
    ).toBe(true);
    expect(
      GrantedAbilityValueSchema.safeParse({
        id: 'invalid-granted-higherBlockAttacker-blocking-requirement',
        timing: 'passive',
        blockingRequirement: { bp: 'higherThanAttacker' },
      }).success,
    ).toBe(false);
  });

  it('requires an explicit nonnegative BP cap on live printed and granted declarations', () => {
    const ability = { id: 'capped-blocking', timing: 'continuous', actions: [] };
    for (const schema of [CardAbilitySchema, GrantedAbilityValueSchema]) {
      expect(
        schema.safeParse({
          ...ability,
          blockingRequirement: { bp: 'atMost', value: 3000 },
        }).success,
      ).toBe(true);
      expect(
        schema.safeParse({
          ...ability,
          blockingRequirement: { bp: 'atMost' },
        }).success,
      ).toBe(false);
      expect(
        schema.safeParse({
          ...ability,
          blockingRequirement: { bp: 'atMost', value: -1 },
        }).success,
      ).toBe(false);
      expect(
        schema.safeParse({
          ...ability,
          timing: 'onPlayed',
          blockingRequirement: { bp: 'atMost', value: 3000 },
        }).success,
      ).toBe(false);
    }
  });
});

describe('continuous attacker combat restrictions', () => {
  const restriction = {
    id: 'conditional-unblockable',
    timing: 'continuous',
    actions: [],
    combatRestrictions: [{ unblockableBy: { isRaided: true } }],
  };

  it('accepts nonempty continuous metadata and rejects delayed or empty forms', () => {
    expect(CardAbilitySchema.safeParse(restriction).success).toBe(true);
    expect(CardAbilitySchema.safeParse({ ...restriction, timing: 'onAttack' }).success).toBe(false);
    expect(CardAbilitySchema.safeParse({ ...restriction, combatRestrictions: [] }).success).toBe(
      false,
    );
  });
});
