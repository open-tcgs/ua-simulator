import { describe, expect, expectTypeOf, it } from 'vitest';
import type { z } from 'zod';
import { getAbilityInstanceId } from './abilityIdentity';
import { instantiateCardDefinition, type CardInstance as InstantiatedCard } from './runtime';
import {
  BaseCardDefinitionSchema,
  BaseCardSchema,
  CardDefinitionSchema,
  CardInstanceRuntimeFieldsSchema,
  CardInstanceSchema,
  LegacyCardInstanceSchema,
  CardsUnderDefinitionSchema,
  CardSchema,
} from './schemas';
import type { CardDefinition, CardInstance, CardInstanceRuntimeFields } from './publicTypes';
import type { CardAbility } from '../actions/publicTypes';

const printed = {
  cardNumber: 'RUNTIME-001',
  name: 'Printed',
  requiredEnergy: 0,
  apCost: 1,
  power: 1000,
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
};

describe('card schema ownership', () => {
  it('keeps the historical definition contract and validates the hydrated instance', () => {
    const definition = CardSchema.parse({
      ...printed,
      gameCardId: 'old-id',
      tempBP: 500,
      tempBPEffects: [{ amount: 500, duration: 'untilStartOfNextTurn' }],
      restForDuration: 2,
      isRaided: true,
      raidedCard: 'base',
      abilitiesSuppressed: true,
      suppressedTimings: ['onPlayed'],
      cardsUnder: [{ ...printed, cardNumber: 'RUNTIME-002' }],
    });
    expect(CardDefinitionSchema).toBe(CardSchema);
    expect(CardsUnderDefinitionSchema).toBe(CardSchema);
    expect(BaseCardSchema).toBe(BaseCardDefinitionSchema);
    expect(CardDefinitionSchema.safeParse({ ...printed, visibility: 'hidden' }).success).toBe(
      false,
    );

    const instance = instantiateCardDefinition(definition, 'instance-1');
    expect(instance).toEqual({
      ...definition,
      gameCardId: 'instance-1',
      visibility: 'public',
      tempKeywords: {},
      tempEnergyGeneration: 0,
      tempAbilities: [],
      suppressionEffects: [],
      abilities: [{ ...definition.abilities[0], id: 'draw-instance-1' }],
      cardsUnder: [
        {
          ...definition.cardsUnder![0],
          gameCardId: 'instance-1',
          visibility: 'public',
          tempKeywords: {},
          tempBP: 0,
          tempBPEffects: [],
          tempEnergyGeneration: 0,
          tempAbilities: [],
          suppressionEffects: [],
          abilities: [{ ...definition.cardsUnder![0].abilities[0], id: 'draw-instance-1' }],
        },
      ],
    });
    expect(LegacyCardInstanceSchema.parse(instance)).toEqual(instance);
    expect(definition.abilities[0].id).toBe('draw');
    expect(definition.gameCardId).toBe('old-id');
    expect(CardInstanceRuntimeFieldsSchema.safeParse(instance).success).toBe(true);
    expect(
      CardInstanceRuntimeFieldsSchema.safeParse({ ...instance, gameCardId: undefined }).success,
    ).toBe(false);
    expect(
      CardInstanceRuntimeFieldsSchema.safeParse({ ...instance, restForDuration: '2' }).success,
    ).toBe(false);
    expectTypeOf<CardInstance>().toMatchTypeOf<z.infer<typeof CardInstanceSchema>>();
    expectTypeOf<z.infer<typeof CardInstanceSchema>>().toMatchTypeOf<CardInstance>();
    expectTypeOf<CardInstance>().not.toHaveProperty('abilities');
    expectTypeOf<InstantiatedCard<CardAbility, CardDefinition>>().toMatchTypeOf<CardInstance>();
    expectTypeOf<CardInstance>().toMatchTypeOf<CardInstanceRuntimeFields>();
  });

  it('retains optional legacy initialization and attachment fields', () => {
    const definition = CardDefinitionSchema.parse(printed);
    expect(definition.cardsUnder).toEqual([]);
    const instance = instantiateCardDefinition(definition, 'physical-card');
    expect(instance.tempBP).toBe(0);
    expect(instance.tempKeywords).toEqual({});
    expect(instance.tempAbilities).toEqual([]);
    const { cardsUnder: _cardsUnder, ...withoutAttachments } = instance;
    expect(LegacyCardInstanceSchema.parse(withoutAttachments)).toEqual(withoutAttachments);
  });
});

describe('printed ability instance identity', () => {
  it('derives stable IDs for the same card and distinct IDs for other copies', () => {
    expect(getAbilityInstanceId('card-1', 'draw', 0)).toBe('draw-card-1');
    expect(getAbilityInstanceId('card-1', 'draw', 1)).toBe('draw-card-1');
    expect(getAbilityInstanceId('card-2', 'draw', 0)).toBe('draw-card-2');
    expect(getAbilityInstanceId('card-1', undefined, 1)).toBe('ability-1-card-1');
    expect(getAbilityInstanceId('card-1', '', 2)).toBe('ability-2-card-1');
  });

  it('preserves the legacy unnamed-ability fallback during generic instantiation', () => {
    const definition = { name: 'Fixture', abilities: [{ id: 'printed' }, {}, { id: '' }] };
    const first = instantiateCardDefinition(definition, 'first');
    const second = instantiateCardDefinition(definition, 'second');
    expect(first.abilities.map((ability) => ability.id)).toEqual([
      'printed-first',
      'ability-1-first',
      'ability-2-first',
    ]);
    expect(second.abilities.map((ability) => ability.id)).toEqual([
      'printed-second',
      'ability-1-second',
      'ability-2-second',
    ]);
    expect(definition.abilities).toEqual([{ id: 'printed' }, {}, { id: '' }]);
  });
});
