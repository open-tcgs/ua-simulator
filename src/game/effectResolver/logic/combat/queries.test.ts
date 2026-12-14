import { describe, expect, it } from 'vitest';
import {
  createTestAbility,
  createTestCard,
  createTestField,
  createTestGameState,
} from '../../../test/factories';
import { hasCannotAttackEffect, hasCannotBlockEffect } from './queries';

const cannot = (id: string, effectType: 'cannotAttack' | 'cannotBlock') => ({
  id,
  timing: 'continuous' as const,
  actions: [
    {
      type: 'replacementEffect' as const,
      effectType,
      restrictions: {},
    },
  ],
});

describe('combat restriction queries', () => {
  it('skips unrelated continuous conditions while finding a combat restriction', () => {
    const irrelevant = createTestAbility({ id: 'unrelated', timing: 'continuous', actions: [] });
    let reads = 0;
    Object.defineProperty(irrelevant, 'conditions', {
      get() {
        reads++;
        return [];
      },
    });
    const card = createTestCard({
      abilities: [irrelevant, cannot('cannot-attack', 'cannotAttack')],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });

    expect(hasCannotAttackEffect(G, card, '0')).toBe(true);
    expect(hasCannotBlockEffect(G, card, '0')).toBe(false);
    expect(reads).toBe(0);
  });

  it('retains explicitly passive combat replacements outside ordinary turn timing', () => {
    const card = createTestCard({
      abilities: [
        { ...cannot('legacy-passive', 'cannotAttack'), timing: 'duringYourTurn', passive: true },
      ],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });
    G.turnPlayerId = '1';

    expect(hasCannotAttackEffect(G, card, '0')).toBe(true);
  });

  it('suppresses base cannot-attack and cannot-block abilities while retaining granted abilities', () => {
    const card = createTestCard({
      gameCardId: 'suppressed-combat-card',
      abilities: [
        cannot('printed-cannot-attack', 'cannotAttack'),
        cannot('printed-cannot-block', 'cannotBlock'),
      ],
      tempAbilities: [
        cannot('granted-cannot-attack', 'cannotAttack'),
        cannot('granted-cannot-block', 'cannotBlock'),
      ],
      suppressionEffects: [{ duration: 'turn', scope: 'base' }],
    });
    const G = createTestGameState({ playerField: createTestField({ frontLine: [card] }) });

    expect(hasCannotAttackEffect(G, card, '0')).toBe(true);
    expect(hasCannotBlockEffect(G, card, '0')).toBe(true);

    card.tempAbilities = [];
    expect(hasCannotAttackEffect(G, card, '0')).toBe(false);
    expect(hasCannotBlockEffect(G, card, '0')).toBe(false);
  });
});
