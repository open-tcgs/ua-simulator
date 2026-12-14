import { describe, expect, it } from 'vitest';
import { CopyBaseAbilitiesActionSchema } from './copyBaseAbilities';

describe('CopyBaseAbilitiesActionSchema', () => {
  it('accepts the closed departed Raid-base choice contract', () => {
    expect(
      CopyBaseAbilitiesActionSchema.safeParse({
        type: 'copyBaseAbilities',
        source: 'triggeringRaidBase',
        activation: 'chooseOne',
        target: 'self',
        abilityTimings: ['onPlayed', 'onSidelined'],
      }).success,
    ).toBe(true);
  });

  it('accepts omitted timings for the departed source default', () => {
    expect(
      CopyBaseAbilitiesActionSchema.safeParse({
        type: 'copyBaseAbilities',
        source: 'triggeringRaidBase',
        activation: 'chooseOne',
      }).success,
    ).toBe(true);
  });

  it.each([
    { activation: undefined },
    { activation: 'chooseOne', abilityTimings: ['onAttack'] },
    { activation: 'chooseOne', target: 'choice' },
    { activation: 'chooseOne', resultKey: 'saved' },
  ])('rejects an invalid departed Raid-base contract: %#', (fields) => {
    expect(
      CopyBaseAbilitiesActionSchema.safeParse({
        type: 'copyBaseAbilities',
        source: 'triggeringRaidBase',
        abilityTimings: ['onPlayed'],
        ...fields,
      }).success,
    ).toBe(false);
  });
});
