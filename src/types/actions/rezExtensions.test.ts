import { describe, expect, it } from 'vitest';
import { CardAbilitySchema, CanonicalEffectActionSchema } from './schemas';

describe('REZ shared authoring surface', () => {
  it('preserves nested choices through canonical ability parsing', () => {
    const ability = {
      id: 'nested',
      timing: 'onPlayed',
      actions: [],
      choices: [
        {
          id: 'parent',
          description: 'Draw first',
          actions: [{ type: 'draw', count: 1 }],
          choices: [{ id: 'child', description: 'Then choose', actions: [] }],
        },
      ],
    };
    expect(CardAbilitySchema.parse(ability)).toEqual(ability);
  });
  it('accepts reference modifiers canonically and rejects unsupported duration', () => {
    const action = {
      type: 'addBpReferenceModifier',
      amount: 1000,
      optional: true,
      referenceRestrictions: { zones: ['hand'], type: 'character' },
      duration: 'turn',
    };
    expect(CanonicalEffectActionSchema.parse(action)).toEqual(action);
    expect(
      CanonicalEffectActionSchema.safeParse({ ...action, duration: 'permanent' }).success,
    ).toBe(false);
  });
  it('keeps reference identity and departure grants on their owning ability schema', () => {
    const ability = {
      id: 'identity',
      timing: 'continuous',
      actions: [],
      revealedReference: { sourceZone: 'hand', effectiveType: 'character', baseBp: 4000 },
    };
    expect(CardAbilitySchema.parse(ability)).toEqual(ability);
    const action = {
      type: 'gainAbility',
      target: 'lastChosen',
      duration: 'untilStartOfNextTurn',
      grantedAbility: {
        id: 'departure',
        timing: 'continuous',
        actions: [],
        departureReplacement: {
          destinationZone: 'hand',
          excludedDestinations: ['hand'],
          sourceOwner: 'opponent',
        },
      },
    };
    expect(CanonicalEffectActionSchema.parse(action)).toEqual(action);
  });
});
