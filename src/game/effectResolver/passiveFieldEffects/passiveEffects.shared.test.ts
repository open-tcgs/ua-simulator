import { describe, expect, it } from 'vitest';
import { createTestCard, createTestGameState } from '../../test/factories';
import {
  assertFieldEffectSafeConditions,
  assertFieldEffectSafeRestrictions,
  getPassiveFieldEffectAbilities,
  getValidSourceCard,
  isTimingActive,
  sourceHasActiveAbility,
  StatModifierEffect,
} from './passiveEffects.shared';

describe('passiveEffects.shared', () => {
  it('selects supported passive timings and explicit passive abilities', () => {
    const source = createTestCard({
      abilities: [
        { id: 'continuous', timing: 'continuous', actions: [] },
        { id: 'your-turn', timing: 'duringYourTurn', actions: [] },
        { id: 'explicit-passive', timing: 'onPlayed', passive: true, actions: [] },
        { id: 'triggered', timing: 'onPlayed', actions: [] },
      ],
    });

    expect(getPassiveFieldEffectAbilities(source).map((ability) => ability.id)).toEqual([
      'continuous',
      'your-turn',
      'explicit-passive',
    ]);
    expect(sourceHasActiveAbility(source, 'continuous', 'continuous')).toBe(true);
    expect(sourceHasActiveAbility(source, 'continuous', 'onPlayed')).toBe(false);
  });

  it('rejects stat-dependent conditions and restrictions, including nested values', () => {
    expect(() =>
      assertFieldEffectSafeConditions([
        { type: 'anyOf', conditions: [{ type: 'bpMin', value: 3000 }] },
      ]),
    ).toThrow('Unsupported stat-dependent field effect condition: bpMin');
    expect(() =>
      assertFieldEffectSafeRestrictions({ anyOf: [{ name: 'safe' }, { apMin: 1 }] }),
    ).toThrow('Unsupported stat-dependent field effect restriction.');
  });

  it('accepts safe restrictions and only resolves the source while it remains on its owner field', () => {
    expect(() => assertFieldEffectSafeRestrictions({ name: 'safe' })).not.toThrow();

    const G = createTestGameState();
    const source = createTestCard({ gameCardId: 'source' });
    const effect: StatModifierEffect = {
      type: 'statModifier',
      stat: 'bp',
      amount: 500,
      targetRestrictions: {},
      sourceCardId: 'source',
      sourceAbilityId: 'aura',
      sourceTiming: 'continuous',
      playerId: '0',
      duration: 'whileSourceOnField',
    };

    G.playerField.frontLine = [source];
    expect(getValidSourceCard(G, effect)).toBe(source);
    G.playerField.sidelined = [source];
    G.playerField.frontLine = [];
    expect(getValidSourceCard(G, effect)).toBeNull();
  });

  it('evaluates turn-window timings from the effect owner perspective', () => {
    expect(isTimingActive('duringYourTurn', '0', '0')).toBe(true);
    expect(isTimingActive('duringYourTurn', '0', '1')).toBe(false);
    expect(isTimingActive('duringOpponentsTurn', '0', '1')).toBe(true);
    expect(isTimingActive('continuous', '0', '1')).toBe(true);
  });
});
