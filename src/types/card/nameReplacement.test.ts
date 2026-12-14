import { describe, expect, it } from 'vitest';
import { CardSchema } from './schemas';
import { CardAbilitySchema } from '../actions/schemas';
const card = {
  name: 'Printed',
  requiredEnergy: 0,
  apCost: 1,
  power: 1000,
  damage: 1,
  energyGeneration: 1,
  restForDuration: 0,
  type: 'character',
  affinities: '',
  rarity: 'C',
  color: 'blue',
  canMoveToFrontLine: true,
  keywords: {},
  cardNumber: 'NAME-CONTRACT-001',
  cardsUnder: [],
};

const replacement = {
  id: 'one-name',
  timing: 'continuous',
  nameReplacement: { name: 'DARKRAIDER' },
  actions: [],
};
describe('conditional name authoring contract', () => {
  it('accepts one continuous replacement and rejects a noncontinuous declaration', () => {
    expect(CardAbilitySchema.safeParse(replacement).success).toBe(true);
    expect(CardAbilitySchema.safeParse({ ...replacement, timing: 'onPlayed' }).success).toBe(false);
  });

  it('accepts intrinsic replacements only as actionless continuous metadata', () => {
    expect(
      CardAbilitySchema.safeParse({
        ...replacement,
        nameReplacement: { name: 'DARKRAIDER', intrinsic: true },
      }).success,
    ).toBe(true);
    expect(
      CardAbilitySchema.safeParse({
        ...replacement,
        nameReplacement: { name: 'DARKRAIDER', intrinsic: true },
        actions: [{ type: 'draw' }],
      }).success,
    ).toBe(false);
    expect(
      CardAbilitySchema.safeParse({
        ...replacement,
        nameReplacement: { name: 'DARKRAIDER', intrinsic: false },
        actions: [{ type: 'draw' }],
      }).success,
    ).toBe(true);
  });
  it('rejects multiple authored replacements instead of guessing precedence', () => {
    expect(
      CardSchema.safeParse({ ...card, abilities: [{ ...replacement, timing: 'continuous' }] })
        .success,
    ).toBe(true);
    expect(
      CardSchema.safeParse({
        ...card,
        abilities: [
          { ...replacement, timing: 'continuous' },
          { ...replacement, id: 'second-name', timing: 'continuous' },
        ],
      }).success,
    ).toBe(false);
  });
});
