import { describe, it, expect } from 'vitest';
import { isAbilitySuppressed } from './isAbilitySuppressed';
import { CharacterCard } from '@core-types';

describe('isAbilitySuppressed', () => {
  const mockCard = (overrides: Partial<CharacterCard> = {}): CharacterCard =>
    ({
      gameCardId: 'test-card',
      name: 'Test Card',
      type: 'character',
      abilities: [],
      keywords: {},
      tempKeywords: {},
      tempBP: 0,
      requiredEnergy: 0,
      apCost: 0,
      affinities: '',
      rarity: 'C',
      color: 'yellow',
      power: 0,
      damage: 0,
      energyGeneration: 0,
      restForDuration: 0,
      canMoveToFrontLine: true,
      cardNumber: 'TEST-001',
      isRaided: false,
      raidTargets: [],
      ...overrides,
    }) as CharacterCard;

  it('returns false if no suppression is active', () => {
    const card = mockCard();
    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(false);
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(false);
  });

  it('returns true if abilitiesSuppressed is true', () => {
    const card = mockCard({ abilitiesSuppressed: true });
    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(true);
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(true);
  });

  it('keeps legacy blanket suppression over later granted abilities', () => {
    const grantedAbility = { id: 'granted', timing: 'onAttack' as const, actions: [] };
    const card = mockCard({ abilitiesSuppressed: true, tempAbilities: [grantedAbility] });

    expect(isAbilitySuppressed(card, grantedAbility)).toBe(true);
  });

  it('returns true if timing is in suppressedTimings', () => {
    const card = mockCard({ suppressedTimings: ['duringYourTurn'] });
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(true);
    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(false);
  });

  it('returns false if timing is NOT in suppressedTimings', () => {
    const card = mockCard({ suppressedTimings: ['onPlayed'] });
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(false);
  });

  it('handles multiple suppressed timings', () => {
    const card = mockCard({ suppressedTimings: ['duringYourTurn', 'onAttack'] });
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(true);
    expect(isAbilitySuppressed(card, 'onAttack')).toBe(true);
    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(false);
  });

  it('returns true for duration-aware blanket suppression', () => {
    const card = mockCard({
      suppressionEffects: [{ duration: 'untilStartOfNextTurn', playerId: '0' }],
    });

    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(true);
    expect(isAbilitySuppressed(card, 'duringYourTurn')).toBe(true);
  });

  it('returns true only for matching duration-aware suppressed timings', () => {
    const card = mockCard({
      suppressionEffects: [
        {
          duration: 'untilStartOfNextTurn',
          suppressedTimings: ['continuous'],
          playerId: '0',
        },
      ],
    });

    expect(isAbilitySuppressed(card, 'continuous')).toBe(true);
    expect(isAbilitySuppressed(card, 'onPlayed')).toBe(false);
  });

  it('suppresses temporary abilities through the same timing query', () => {
    const card = mockCard({
      tempAbilities: [
        {
          id: 'temporary-continuous',
          timing: 'continuous',
          actions: [],
          duration: 'untilStartOfNextTurn',
        },
      ],
      suppressionEffects: [
        {
          duration: 'untilStartOfNextTurn',
          suppressedTimings: ['continuous'],
          playerId: '0',
        },
      ],
    });
    const temporaryAbility = card.tempAbilities?.[0];

    expect(temporaryAbility).toBeDefined();
    expect(isAbilitySuppressed(card, temporaryAbility!.timing)).toBe(true);
  });

  it('suppresses only printed abilities for base scope and retains granted abilities', () => {
    const printedAbility = { id: 'printed', timing: 'onAttack' as const, actions: [] };
    const grantedAbility = { id: 'granted', timing: 'onAttack' as const, actions: [] };
    const card = mockCard({
      abilities: [printedAbility],
      tempAbilities: [grantedAbility],
      suppressionEffects: [{ duration: 'turn', scope: 'base' }],
    });

    expect(isAbilitySuppressed(card, printedAbility)).toBe(true);
    expect(isAbilitySuppressed(card, grantedAbility)).toBe(false);
  });
});
