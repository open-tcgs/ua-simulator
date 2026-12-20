import { describe, expect, it } from 'vitest';
import { CardRestrictionsSchema } from './index';

describe('CardRestrictionsSchema', () => {
  it('allows current BP equality alongside existing source properties', () => {
    const matchesSourceCardProperties = ['cardNumber', 'currentBp'];
    expect(CardRestrictionsSchema.parse({ matchesSourceCardProperties })).toEqual({
      matchesSourceCardProperties,
    });
    expect(
      CardRestrictionsSchema.safeParse({ matchesSourceCardProperties: ['baseBp'] }).success,
    ).toBe(false);
  });

  it.each([
    true,
    false,
    { sourceOwner: 'self' },
    { sourceOwner: 'opponent' },
    { sourceOwner: 'self', cause: 'ability' },
  ])('accepts and preserves restedThisTurn %j', (restedThisTurn) => {
    const parsed = CardRestrictionsSchema.parse({ restedThisTurn });
    expect(parsed.restedThisTurn).toEqual(restedThisTurn);
  });

  it.each([
    {},
    { sourceOwner: 'any' },
    { sourceOwner: '0' },
    { sourceOwner: 'self', extra: true },
    { sourceOwner: 'self', cause: 'cost' },
  ])('rejects invalid rest-history provenance %j', (restedThisTurn) => {
    expect(CardRestrictionsSchema.safeParse({ restedThisTurn }).success).toBe(false);
  });

  it('accepts a minimum total required energy for a selection', () => {
    expect(CardRestrictionsSchema.safeParse({ selectionRequiredEnergyMin: 4 }).success).toBe(true);
    expect(CardRestrictionsSchema.safeParse({ selectionRequiredEnergyMin: -1 }).success).toBe(
      false,
    );
  });
  it('accepts the field-relative name predicate and its inverse', () => {
    expect(CardRestrictionsSchema.safeParse({ notNamedOnField: true }).success).toBe(true);
    expect(CardRestrictionsSchema.safeParse({ notNamedOnField: false }).success).toBe(true);
  });
  it('accepts the source identity predicate and its inverse', () => {
    expect(CardRestrictionsSchema.safeParse({ isSource: true }).success).toBe(true);
    expect(CardRestrictionsSchema.safeParse({ isSource: false }).success).toBe(true);
  });
  it('accepts one excluded trigger type', () => {
    expect(CardRestrictionsSchema.safeParse({ excludeTriggerTypes: ['special'] }).success).toBe(
      true,
    );
  });

  it('accepts and preserves base required energy minimum', () => {
    const parsed = CardRestrictionsSchema.safeParse({ baseRequiredEnergyMin: 1 });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.baseRequiredEnergyMin).toBe(1);
  });

  it('rejects a negative base required energy minimum', () => {
    expect(CardRestrictionsSchema.safeParse({ baseRequiredEnergyMin: -1 }).success).toBe(false);
  });

  it('accepts multiple excluded trigger types', () => {
    expect(
      CardRestrictionsSchema.safeParse({ excludeTriggerTypes: ['special', 'active'] }).success,
    ).toBe(true);
  });

  it('rejects invalid excluded trigger types', () => {
    expect(
      CardRestrictionsSchema.safeParse({ excludeTriggerTypes: ['not-a-trigger'] }).success,
    ).toBe(false);
  });

  it('accepts effective keyword predicates and composition', () => {
    expect(
      CardRestrictionsSchema.safeParse({
        currentAttacker: true,
        targetField: 'opponent',
        type: 'character',
        zones: ['frontLine'],
        hasEffectiveKeyword: 'impact',
      }).success,
    ).toBe(true);
    expect(CardRestrictionsSchema.safeParse({ hasEffectiveKeyword: 'nullifyImpact' }).success).toBe(
      true,
    );
    expect(
      CardRestrictionsSchema.safeParse({
        anyOf: [{ hasEffectiveKeyword: 'impact+' }, { hasEffectiveKeyword: 'snipe' }],
      }).success,
    ).toBe(true);
  });

  it('rejects invalid or array effective keyword predicates', () => {
    expect(CardRestrictionsSchema.safeParse({ hasEffectiveKeyword: 'not-a-keyword' }).success).toBe(
      false,
    );
    expect(
      CardRestrictionsSchema.safeParse({ hasEffectiveKeyword: ['impact', 'snipe'] }).success,
    ).toBe(false);
  });

  it('accepts and preserves under-card aggregate dynamic BP sources', () => {
    const parsed = CardRestrictionsSchema.safeParse({
      dynamicBpMax: {
        baseValue: 0,
        sources: [
          {
            source: 'fieldCount',
            perCount: 1000,
            targetField: 'self',
            zones: ['frontLine', 'energyLine'],
            restrictions: { affinity: 'Spirit Beast' },
          },
          {
            source: 'underCardAggregate',
            perCount: 1000,
            targetField: 'self',
            parentZones: ['frontLine'],
            parentRestrictions: { type: 'character' },
            underCardRestrictions: { visibility: 'hidden' },
          },
        ],
      },
    });

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.dynamicBpMax).toMatchObject({
      sources: [
        { source: 'fieldCount', targetField: 'self', zones: ['frontLine', 'energyLine'] },
        {
          source: 'underCardAggregate',
          parentZones: ['frontLine'],
          parentRestrictions: { type: 'character' },
          underCardRestrictions: { visibility: 'hidden' },
        },
      ],
    });
  });

  it('rejects malformed under-card aggregate dynamic BP sources', () => {
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: {
          baseValue: 0,
          sources: [
            {
              source: 'underCardAggregate',
              perCount: 1000,
              underCardRestrictions: { visibility: 'hidden' },
            },
          ],
        },
      }).success,
    ).toBe(false);

    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: {
          baseValue: 0,
          sources: [
            {
              source: 'underCardAggregate',
              perCount: 1000,
              parentZones: ['frontLine'],
              underCardRestrictions: { visibility: 'hidden', targetField: 'self' },
            },
          ],
        },
      }).success,
    ).toBe(false);
  });

  it('accepts captured current BP only for the last moved card', () => {
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: {
          source: 'lastMovedCard',
          attribute: 'currentBp',
        },
      }).success,
    ).toBe(true);

    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: {
          source: 'sourceCurrentBp',
          attribute: 'currentBp',
        },
      }).success,
    ).toBe(false);

    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: {
          source: 'lastMovedCard',
          attribute: 'bogus',
        },
      }).success,
    ).toBe(false);
  });

  it('uses the dynamic count schema for computed BP limits', () => {
    const count = {
      source: 'playedCardHistory',
      cardType: 'event',
      baseValue: 3000,
      perCount: 1000,
      excludeSourcePlay: true,
    };
    expect(
      CardRestrictionsSchema.safeParse({ dynamicBpMax: { source: 'dynamicCount', count } }).success,
    ).toBe(true);
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: { source: 'dynamicCount', count: { ...count, cardType: 'invalid' } },
      }).success,
    ).toBe(false);
  });

  it('accepts only the active state for an AP count', () => {
    const count = { source: 'apCount', state: 'active', baseValue: 0, perCount: 1 };
    expect(
      CardRestrictionsSchema.safeParse({ dynamicBpMax: { source: 'dynamicCount', count } }).success,
    ).toBe(true);
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: { source: 'dynamicCount', count: { ...count, state: 'used' } },
      }).success,
    ).toBe(false);
  });

  it('accepts a nonblank saved-result BP sum source only', () => {
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: { source: 'savedResultBpSum', resultKey: 'removed-cards' },
      }).success,
    ).toBe(true);
    expect(
      CardRestrictionsSchema.safeParse({
        dynamicBpMax: { source: 'savedResultBpSum', resultKey: '   ' },
      }).success,
    ).toBe(false);
  });

  it('accepts exclusions against a previously chosen card property', () => {
    expect(
      CardRestrictionsSchema.safeParse({ excludesChosenCardProperties: ['name'] }).success,
    ).toBe(true);
  });

  it('accepts required energy as a previously chosen card property', () => {
    expect(
      CardRestrictionsSchema.safeParse({ matchesChosenCardProperties: ['requiredEnergy'] }).success,
    ).toBe(true);
    expect(
      CardRestrictionsSchema.safeParse({ excludesChosenCardProperties: ['requiredEnergy'] })
        .success,
    ).toBe(true);
  });

  it('rejects invalid previously chosen card exclusion properties', () => {
    expect(
      CardRestrictionsSchema.safeParse({ excludesChosenCardProperties: ['gameCardId'] }).success,
    ).toBe(false);
  });

  it('preserves the printed card number comparison against a previously chosen card', () => {
    const restrictions = { excludesChosenCardProperties: ['cardNumber'] };
    expect(CardRestrictionsSchema.parse(restrictions)).toEqual(restrictions);
  });

  it('accepts a named saved-scalar required-energy restriction and rejects malformed keys', () => {
    expect(
      CardRestrictionsSchema.safeParse({
        matchesSavedScalarRequiredEnergy: { resultKey: 'selected-required-energy' },
      }).success,
    ).toBe(true);
    expect(CardRestrictionsSchema.safeParse({ matchesSavedScalarRequiredEnergy: {} }).success).toBe(
      false,
    );
    expect(
      CardRestrictionsSchema.safeParse({
        matchesSavedScalarRequiredEnergy: { resultKey: '' },
      }).success,
    ).toBe(false);
  });

  it('requires a keyword and a finite positive integer effective value', () => {
    expect(CardRestrictionsSchema.safeParse({ hasEffectiveKeywordValue: 2 }).success).toBe(false);
    expect(
      CardRestrictionsSchema.safeParse({
        hasEffectiveKeyword: 'damageX',
        hasEffectiveKeywordValue: 0,
      }).success,
    ).toBe(false);
    expect(
      CardRestrictionsSchema.safeParse({
        hasEffectiveKeyword: 'damageX',
        hasEffectiveKeywordValue: 2.5,
      }).success,
    ).toBe(false);
    expect(
      CardRestrictionsSchema.safeParse({
        hasEffectiveKeyword: 'damageX',
        hasEffectiveKeywordValue: 2,
      }).success,
    ).toBe(true);
  });
});
