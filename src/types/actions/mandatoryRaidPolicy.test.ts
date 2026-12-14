import { describe, expect, it } from 'vitest';
import { CardAbilitySchema } from './schemas';

const raidAction = {
  type: 'raid' as const,
  target: 'choice' as const,
  restrictions: { matchesRaidSource: true, zones: ['frontLine' as const], maxSelection: 1 },
};

describe('mandatory-if-able Raid policy schema', () => {
  it('accepts only onTrigger Raid abilities with a Raid action', () => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'mandatory-raid',
        timing: 'onTrigger',
        triggerType: 'raid',
        raidPolicy: 'mandatoryIfAble',
        actions: [raidAction],
      }).success,
    ).toBe(true);
  });

  it.each([
    { timing: 'onPlayed', triggerType: 'raid' },
    { timing: 'onTrigger', triggerType: 'active' },
  ])('rejects policy outside an onTrigger Raid ability (%o)', (metadata) => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'invalid-mandatory-raid',
        ...metadata,
        raidPolicy: 'mandatoryIfAble',
        actions: [raidAction],
      }).success,
    ).toBe(false);
  });

  it('rejects policy without a Raid action', () => {
    expect(
      CardAbilitySchema.safeParse({
        id: 'missing-raid-action',
        timing: 'onTrigger',
        triggerType: 'raid',
        raidPolicy: 'mandatoryIfAble',
        actions: [{ type: 'draw', count: 1 }],
      }).success,
    ).toBe(false);
  });
});
