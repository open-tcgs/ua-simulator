import { clearRaidBaseLink } from '../../game/movement/stackTopology';
import { describe, expect, it } from 'vitest';
import {
  BaseCardDefinitionSchema,
  CardDefinitionSchema,
  CardInstanceRuntimeFieldsSchema,
  CardInstanceSchema,
} from './schemas';
import { instantiateCardDefinition } from './runtime';
import { createNativeInstance } from './nativeInstance';

import {
  getCardProperty,
  getPrintedAbilities,
  resolveCardDefinition,
  withCardDefinitions,
} from '../../game/selectors/cardDefinitionResolver';

const printed = CardDefinitionSchema.parse({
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

describe('native card instances', () => {
  it('keeps physical identities and ability usage distinct across a JSON round trip', () => {
    const a = createNativeInstance(printed, 'a');
    const b = createNativeInstance(printed, 'b');
    a.tempBP += 1000;
    const [first, second] = CardInstanceSchema.array().parse(JSON.parse(JSON.stringify([a, b])));
    withCardDefinitions(
      () => printed,
      () => {
        expect(resolveCardDefinition(first)).toBe(resolveCardDefinition(second));
        expect(resolveCardDefinition(first).power).toBe(4000);
        expect(first.tempBP).toBe(1000);
        expect(second.tempBP).toBe(0);
        expect(getPrintedAbilities(first)[0].id).toBe('draw-a');
        expect(getPrintedAbilities(second)[0].id).toBe('draw-b');
      },
    );
    expect(printed.abilities[0].id).toBe('draw');
    expect(first).not.toHaveProperty('abilities');
    expect(first).not.toHaveProperty('power');
    expect(CardInstanceSchema.safeParse({ ...a, name: printed.name }).success).toBe(false);
  });

  it('retains initialization values without sharing mutable data or copying printed fields', () => {
    const input = CardDefinitionSchema.parse({
      ...printed,
      restForDuration: 2,
      tempBP: 500,
      tempBPEffects: [{ amount: 500, duration: 'untilStartOfNextTurn' }],
      tempAbilities: printed.abilities,
      abilitiesSuppressed: true,
      suppressedTimings: ['onPlayed'],
      isRaided: true,
      raidedCard: 'base',
      cardsUnder: [{ ...printed, cardNumber: 'TEST-002' }],
    });
    const first = createNativeInstance(input, 'a');
    const second = createNativeInstance(input, 'b');
    const legacy = instantiateCardDefinition(input, 'a');
    expect(first).toEqual({
      ...CardInstanceRuntimeFieldsSchema.parse(legacy),
      cardsUnder: [
        {
          ...CardInstanceRuntimeFieldsSchema.parse(legacy.cardsUnder![0]),
          gameCardId: 'a/under/0',
          cardsUnder: [],
        },
      ],
    });
    expect(CardInstanceSchema.parse(first)).toEqual(first);
    expect(CardInstanceSchema.safeParse({ ...first, cardsUnder: [legacy] }).success).toBe(false);
    first.tempBPEffects![0].amount = 0;
    first.tempAbilities![0].actions.length = 0;
    expect(input.tempBPEffects![0].amount).toBe(500);
    expect(second.tempAbilities![0].actions).toHaveLength(1);
  });

  it('gives authored siblings and nested copies distinct deterministic IDs', () => {
    const input = CardDefinitionSchema.parse({
      ...printed,
      cardsUnder: [printed, { ...printed, cardsUnder: [printed] }],
    });
    const stack = createNativeInstance(input, 'a');
    const [left, right] = stack.cardsUnder!;
    const ids = [stack, left, right, right.cardsUnder![0]].map((card) => card.gameCardId);
    expect(new Set(ids).size).toBe(4);
    expect(createNativeInstance(input, 'a')).toEqual(stack);
  });

  it('rejects unresolved keys and accidental substitutions', () => {
    const card = createNativeInstance(printed);
    expect(() => resolveCardDefinition(card)).toThrow('TEST-001');
    withCardDefinitions(
      () => printed,
      () => {
        expect(() =>
          withCardDefinitions(
            () => undefined,
            () => getPrintedAbilities(card),
          ),
        ).toThrow('TEST-001');
        expect(resolveCardDefinition(card)).toBe(printed);
        expect(() => resolveCardDefinition({ ...card, cardNumber: 'OTHER' })).toThrow('OTHER');
      },
    );
    expect(() => resolveCardDefinition(card)).toThrow('TEST-001');
  });
});

it('requires explicit ownership of every authored and runtime field', () => {
  const printedOnly = [
    'requiredEnergy',
    'apCost',
    'alternateDeckApCost',
    'name',
    'affinities',
    'rarity',
    'color',
    'intrinsicColorIdentity',
    'alternateRequiredEnergy',
    'handToSidelineRequiredEnergy',
    'prePlayTargetSelection',
    'prePlayRevealSelection',
    'power',
    'damage',
    'energyGeneration',
    'type',
    'canMoveToFrontLine',
    'prohibitedFieldEntryZones',
    'intrinsicMovementRestriction',
    'intrinsicReadyRestriction',
    'playRestrictions',
    'fieldPlayRestrictions',
    'limitOverflowDestination',
    'movementReplacementRules',
    'description',
    'abilities',
    'keywords',
    'raidTargets',
    'steppedRaidTargets',
    'raidTargetRestrictions',
    'aliases',
    'treatedAsNames',
    'alternateCardNumbers',
    'ruleModifiers',
    'language',
    'series',
    'verified',
    'parsingSource',
    'auditLog',
    'imageSrc',
    'combatRestrictions',
    'allowMixedEnergyFromHand',
  ];
  const initialValues = [
    'restForDuration',
    'tempKeywords',
    'tempBP',
    'tempBPEffects',
    'isRaided',
    'raidedCard',
    'abilitiesSuppressed',
    'suppressedTimings',
    'suppressionEffects',
    'tempEnergyGeneration',
    'tempAbilities',
  ];
  // Authored gameCardId is accepted for compatibility. The factory assigns a fresh ID per copy.
  const keys = ['cardNumber', 'gameCardId'];
  const liveOnly = ['projectedPermanentEnergy', 'visibility', 'privateWindowHandEntry', 'drawnThisTurn'];
  expect(Object.keys(BaseCardDefinitionSchema.shape).sort()).toEqual(
    [...printedOnly, ...keys, ...initialValues].sort(),
  );
  expect(Object.keys(CardInstanceRuntimeFieldsSchema.shape).sort()).toEqual(
    [...keys, ...initialValues, ...liveOnly].sort(),
  );
});

it('never restores cleared runtime properties from registry defaults after JSON', () => {
  const definition = {
    ...printed,
    isRaided: true,
    raidedCard: 'old-base',
    abilitiesSuppressed: true,
  };
  const copy = createNativeInstance(definition, 'top');
  clearRaidBaseLink(copy);
  delete copy.abilitiesSuppressed;
  const restored = CardInstanceSchema.parse(JSON.parse(JSON.stringify(copy)));
  withCardDefinitions(
    () => definition,
    () => {
      expect(getCardProperty(restored, 'raidedCard')).toBeUndefined();
      expect(getCardProperty(restored, 'abilitiesSuppressed')).toBeUndefined();
      expect(getCardProperty(restored, 'isRaided')).toBe(false);
      expect(getCardProperty(restored, 'name')).toBe(printed.name);
    },
  );
});
