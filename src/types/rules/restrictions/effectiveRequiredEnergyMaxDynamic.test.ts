import { describe, expect, it } from 'vitest';
import { CardRestrictionsSchema } from './schema';
import { EFFECTIVE_REQUIRED_ENERGY_MAX_DYNAMIC_SCHEMA_VERSION, EffectiveRequiredEnergyMaxDynamicSchema, EffectiveRequiredEnergyMaxDynamicSchemaVersionSchema } from './effectiveRequiredEnergyMaxDynamic';
import { LegacyDynamicThresholdSchema } from './dynamicBpMax';

const currentRegistryOccurrences = [
  { baseValue: 1, perCount: 1, source: 'zoneAggregate', zone: 'sidelined', targetField: 'self', mode: 'count', restrictions: { type: 'site', excludeSource: true } },
  { baseValue: 0, perCount: 1, source: 'fieldCount', restrictions: { targetField: 'self', zones: ['frontLine', 'energyLine'], hasAnyTrigger: false } },
  { source: 'energyCount', baseValue: 0, perCount: 1 },
  { source: 'energyCount', baseValue: 0, perCount: 1 },
  { baseValue: 0, perCount: 1, source: 'zoneAggregate', zone: 'removal', mode: 'distinct', distinctBy: 'name', restrictions: { affinity: 'Squad Alpha' } },
  { baseValue: 0, source: 'removalCount', perCount: 1 },
  { baseValue: 0, sources: [{ source: 'underCardAggregate', perCount: 1, targetField: 'self', parentZones: ['frontLine', 'energyLine'], underCardRestrictions: { visibility: 'hidden' } }] },
] as const;

describe('effective required-energy dynamic restriction', () => {
  it('accepts every current registry shape and preserves recursive restrictions', () => {
    for (const value of currentRegistryOccurrences) {
      const parsed = EffectiveRequiredEnergyMaxDynamicSchema.safeParse(value);
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data).toEqual(value);
      const wrapped = CardRestrictionsSchema.safeParse({ effectiveRequiredEnergyMaxDynamic: value });
      expect(wrapped.success).toBe(true);
      if (wrapped.success) expect(wrapped.data.effectiveRequiredEnergyMaxDynamic).toEqual(value);
    }
    expect(CardRestrictionsSchema.safeParse({
      effectiveRequiredEnergyMaxDynamic: {
        baseValue: 0,
        perCount: 1,
        source: 'fieldCount',
        restrictions: { anyOf: [{ affinity: 'Example Archive' }, { dynamicBpMax: { source: 'energyCount', baseValue: 0, perCount: 1 } }] },
      },
    }).success).toBe(true);
  });

  it('exposes the strict leaf schema version without adding a card field', () => {
    expect(EffectiveRequiredEnergyMaxDynamicSchemaVersionSchema.parse(EFFECTIVE_REQUIRED_ENERGY_MAX_DYNAMIC_SCHEMA_VERSION)).toBe(
      'effective-required-energy-max-dynamic-v2',
    );
  });

  it('rejects arbitrary, unknown, and malformed threshold payloads', () => {
    expect(EffectiveRequiredEnergyMaxDynamicSchema.safeParse(42).success).toBe(false);
    expect(EffectiveRequiredEnergyMaxDynamicSchema.safeParse({ baseValue: 0, perCount: 1, source: 'banana' }).success).toBe(false);
    expect(EffectiveRequiredEnergyMaxDynamicSchema.safeParse({ baseValue: 0, perCount: 1, source: 'energyCount', nestedUnknown: true }).success).toBe(false);
    expect(EffectiveRequiredEnergyMaxDynamicSchema.safeParse({ baseValue: 0, sources: [{ source: 'underCardAggregate', perCount: 1, parentZones: ['frontLine'], unknown: true }] }).success).toBe(false);
  });

  it('keeps legacy BP threshold stripping separate from strict Energy validation', () => {
    const legacy = { baseValue: 0, perCount: 1, source: 'energyCount', includeSourceField: true };
    expect(LegacyDynamicThresholdSchema.safeParse(legacy).success).toBe(true);
    expect(EffectiveRequiredEnergyMaxDynamicSchema.safeParse(legacy).success).toBe(false);
  });
});
