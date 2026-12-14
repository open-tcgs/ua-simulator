import { describe, expect, it } from 'vitest';
import { CanonicalEffectActionSchema } from './schemas';
import { EffectTargetSchema, NonCausalEffectTargetSchema } from './target';

describe('canonical legacy action surface', () => {
  it('accepts raid target restrictions consumed by the raid handler', () => {
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'raid',
        target: 'choice',
        restrictions: { matchesRaidSource: true, zones: ['frontLine', 'energyLine'] },
      }).success,
    ).toBe(true);
  });

  it('accepts moveToZone count and explicit running-result executeIfCount source', () => {
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'moveToZone',
        target: 'choice',
        destinationZone: 'sidelined',
        count: 1,
        executeIfCount: { source: 'lastActionResultCount', operator: '>=', value: 1 },
      }).success,
    ).toBe(true);
  });

  it('limits causalSource to non-interactive gain actions', () => {
    expect(EffectTargetSchema.safeParse('causalSource').success).toBe(true);
    expect(NonCausalEffectTargetSchema.safeParse('causalSource').success).toBe(false);
    expect(EffectTargetSchema.safeParse('directReturnedRaidBase').success).toBe(false);
    expect(EffectTargetSchema.safeParse('not-a-target').success).toBe(false);

    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'gainKeyword',
        target: 'causalSource',
        keyword: 'doubleAttack',
      }).success,
    ).toBe(true);
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'gainAbility',
        target: 'causalSource',
        grantedAbility: { id: 'causal-grant', timing: 'continuous', actions: [] },
      }).success,
    ).toBe(true);

    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'gainKeyword',
        target: 'causalSource',
        keyword: 'doubleAttack',
        isInteractive: true,
        chosenTargets: ['wrong-target'],
        validTargets: ['wrong-target'],
        restrictions: { minSelection: 1, maxSelection: 1 },
      }).success,
    ).toBe(false);
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'sideline',
        target: 'causalSource',
      }).success,
    ).toBe(false);
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'modifyBP',
        target: 'causalSource',
        amount: 1000,
      }).success,
    ).toBe(false);
  });

  it('limits triggeringCard to context-preserving move and state actions', () => {
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'moveToZone',
        target: 'triggeringCard',
        destinationZone: 'sidelined',
      }).success,
    ).toBe(true);
    expect(
      CanonicalEffectActionSchema.safeParse({
        type: 'switchState',
        target: 'triggeringCard',
        state: 'active',
      }).success,
    ).toBe(true);
    expect(
      CanonicalEffectActionSchema.safeParse({ type: 'sideline', target: 'triggeringCard' }).success,
    ).toBe(false);
    expect(EffectTargetSchema.safeParse('triggeringCard').success).toBe(false);
  });
});
