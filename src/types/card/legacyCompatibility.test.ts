import { describe, expect, it, vi } from 'vitest';
import { CardDefinitionSchema, CardInstanceSchema } from './schemas';
import { instantiateCardDefinition } from './runtime';
import { extractLegacyInstance, projectLegacyCard } from './legacyCompatibility';

const definition = CardDefinitionSchema.parse({
  cardNumber: 'TEST-001',
  name: 'Printed',
  requiredEnergy: 0,
  apCost: 1,
  power: 4000,
  damage: 1,
  energyGeneration: 1,
  restForDuration: 0,
  affinities: '',
  rarity: 'C',
  color: 'blue',
  type: 'character',
  canMoveToFrontLine: true,
  keywords: {},
  abilities: [{ id: 'draw', timing: 'onPlayed', actions: [{ type: 'draw', count: 1 }] }],
});

describe('legacy card compatibility', () => {
  it('preserves runtime values, nested identities and ability bindings across serialization', () => {
    const stack = {
      ...instantiateCardDefinition(definition, 'a'),
      tempBP: 1000,
      cardsUnder: [{ ...instantiateCardDefinition(definition, 'b'), drawnThisTurn: true }],
    };
    const saved = JSON.parse(JSON.stringify(stack));
    const native = extractLegacyInstance(saved);
    expect(CardInstanceSchema.parse(native)).toEqual(native);
    expect(native.cardsUnder?.[0]).not.toHaveProperty('name');
    const full = projectLegacyCard(
      native,
      () => definition,
      () => undefined,
    );
    expect(JSON.parse(JSON.stringify(full))).toEqual(saved);
    expect(full.cardsUnder?.[0].abilities[0].id).toBe('draw-b');
    expect(definition.abilities[0].id).toBe('draw');
  });

  it('masks before attempting to resolve a hidden attachment', () => {
    const card = instantiateCardDefinition(definition, 'a');
    const child = instantiateCardDefinition(definition, 'b');
    const native = extractLegacyInstance({
      ...card,
      cardsUnder: [{ ...child, visibility: 'hidden' }],
    });
    const lookup = vi.fn(() => definition);
    const back = projectLegacyCard(
      extractLegacyInstance(card),
      () => definition,
      () => undefined,
    );
    const result = projectLegacyCard(native, lookup, (c) =>
      c.visibility === 'hidden' ? back : undefined,
    );
    expect(result.cardsUnder).toEqual([back]);
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(() =>
      projectLegacyCard(
        native,
        () => undefined,
        () => undefined,
      ),
    ).toThrow('Missing');
  });
});
