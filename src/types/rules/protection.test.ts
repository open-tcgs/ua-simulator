import { describe, it, expect } from 'vitest';
import { ProtectionRuleSchema } from './protection';
import { CardSchema } from '../card/schemas';

describe('ProtectionRule Schema', () => {
  it('should validate a valid block protection rule', () => {
    const rule = {
      sources: ['character', 'event'],
      actions: ['choose'],
      sourceOwner: 'opponent',
      enforcement: { mode: 'block' },
    };
    const result = ProtectionRuleSchema.safeParse(rule);
    expect(result.success).toBe(true);
  });

  it('accepts a static hand tax and rejects invalid or dynamic tax counts', () => {
    const parse = (cost: unknown) =>
      ProtectionRuleSchema.safeParse({ actions: ['choose'], enforcement: { mode: 'tax', cost } })
        .success;
    expect(parse({ placeFromHandToSideline: true, sidelineCount: 2 })).toBe(true);
    for (const sidelineCount of [0, -1, 1.5])
      expect(parse({ placeFromHandToSideline: true, sidelineCount })).toBe(false);
    expect(parse({ sidelineCount: 2 })).toBe(false);
    expect(
      parse({
        placeFromHandToSideline: true,
        dynamicSidelineCount: { source: 'handCount', baseValue: 1, perCount: 1 },
      }),
    ).toBe(false);
  });
  it('should validate a valid tax protection rule', () => {
    const rule = {
      sources: ['ability'],
      actions: ['choose'],
      enforcement: {
        mode: 'tax',
        cost: { ap: 1 },
      },
    };
    const result = ProtectionRuleSchema.safeParse(rule);
    expect(result.success).toBe(true);
  });

  it('should validate passive rules without duration', () => {
    const rule = {
      sources: ['trigger'],
      actions: ['sideline'],
    };
    const result = ProtectionRuleSchema.safeParse(rule);
    expect(result.success).toBe(true);
  });

  it('should validate granted rules with duration', () => {
    const rule = {
      sources: ['ability'],
      actions: ['all'],
      duration: 'turn',
    };
    const result = ProtectionRuleSchema.safeParse(rule);
    expect(result.success).toBe(true);
  });

  it('accepts negative-only modifyBP block protection', () => {
    expect(
      ProtectionRuleSchema.safeParse({
        actions: ['modifyBP'],
        modifierSign: 'negative',
        enforcement: { mode: 'block' },
      }).success,
    ).toBe(true);
  });

  it('accepts resting-qualified switch-state block protection', () => {
    expect(
      ProtectionRuleSchema.safeParse({
        actions: ['switchState'],
        targetState: 'resting',
        enforcement: { mode: 'block' },
      }).success,
    ).toBe(true);
  });

  it('rejects resting qualification for tax or non-switch protection', () => {
    expect(
      ProtectionRuleSchema.safeParse({
        actions: ['choose'],
        targetState: 'resting',
        enforcement: { mode: 'block' },
      }).success,
    ).toBe(false);
    expect(
      ProtectionRuleSchema.safeParse({
        actions: ['switchState'],
        targetState: 'resting',
        enforcement: { mode: 'tax', cost: { ap: 1 } },
      }).success,
    ).toBe(false);
  });

  it('rejects negative-only tax protection', () => {
    expect(
      ProtectionRuleSchema.safeParse({
        actions: ['modifyBP'],
        modifierSign: 'negative',
        enforcement: { mode: 'tax', cost: { ap: 1 } },
      }).success,
    ).toBe(false);
  });

  it('should reject invalid keys', () => {
    const rule = {
      sources: ['ability'],
      invalidKey: true,
    };
    const result = ProtectionRuleSchema.safeParse(rule);
    expect(result.success).toBe(false);
  });
});

describe('Protection Legacy Rejection', () => {
  it('rejects legacy ability targetingProtection', () => {
    const cardInput = {
      cardNumber: 'TEST-1',
      name: 'Test Card',
      type: 'character',
      color: 'red',
      apCost: 1,
      requiredEnergy: 1,
      energyGeneration: 1,
      power: 1000,
      damage: 1,
      affinities: '',
      rarity: 'C',
      keywords: {},
      restForDuration: 1,
      canMoveToFrontLine: true,
      abilities: [
        {
          id: 'TEST-1-1',
          timing: 'continuous',
          targetingProtection: [
            {
              sourceType: 'event',
              sourceOwner: 'opponent',
            },
          ],
          actions: [],
        },
      ],
    };

    const parseResult = CardSchema.safeParse(cardInput);
    expect(parseResult.success).toBe(false);
  });

  it('rejects legacy ability targetingProtection without source qualifiers', () => {
    const cardInput = {
      cardNumber: 'TEST-1B',
      name: 'Test Card',
      type: 'character',
      color: 'red',
      apCost: 1,
      requiredEnergy: 1,
      energyGeneration: 1,
      power: 1000,
      damage: 1,
      affinities: '',
      rarity: 'C',
      keywords: {},
      restForDuration: 1,
      canMoveToFrontLine: true,
      abilities: [
        {
          id: 'TEST-1B-1',
          timing: 'continuous',
          targetingProtection: [
            {
              sourceOwner: 'opponent',
            },
          ],
          actions: [],
        },
      ],
    };

    const parseResult = CardSchema.safeParse(cardInput);
    expect(parseResult.success).toBe(false);
  });

  it('rejects legacy ability targetingTax', () => {
    const cardInput = {
      cardNumber: 'TEST-2',
      name: 'Test Card 2',
      type: 'character',
      color: 'red',
      apCost: 1,
      requiredEnergy: 1,
      energyGeneration: 1,
      power: 1000,
      damage: 1,
      affinities: '',
      rarity: 'C',
      keywords: {},
      restForDuration: 1,
      canMoveToFrontLine: true,
      abilities: [
        {
          id: 'TEST-2-1',
          timing: 'continuous',
          targetingTax: {
            cost: { ap: 1 },
            restrictions: { type: 'character' },
          },
          actions: [],
        },
      ],
    };

    const parseResult = CardSchema.safeParse(cardInput);
    expect(parseResult.success).toBe(false);
  });

  it('rejects legacy targetingTax sourceType restrictions instead of lifting them', () => {
    const cardInput = {
      cardNumber: 'TEST-2B',
      name: 'Test Card 2B',
      type: 'character',
      color: 'red',
      apCost: 1,
      requiredEnergy: 1,
      energyGeneration: 1,
      power: 1000,
      damage: 1,
      affinities: '',
      rarity: 'C',
      keywords: {},
      restForDuration: 1,
      canMoveToFrontLine: true,
      abilities: [
        {
          id: 'TEST-2B-1',
          timing: 'continuous',
          targetingTax: {
            cost: { placeFromHandToSideline: true },
            restrictions: { sourceType: 'character', color: ['red'] },
          },
          actions: [],
        },
      ],
    };

    const parseResult = CardSchema.safeParse(cardInput);
    expect(parseResult.success).toBe(false);
  });
});
