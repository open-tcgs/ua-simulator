import { z } from 'zod';
import { DynamicThresholdSchema } from './dynamicBpMax';

export const EFFECTIVE_REQUIRED_ENERGY_MAX_DYNAMIC_SCHEMA_VERSION = 'effective-required-energy-max-dynamic-v2' as const;
export const EffectiveRequiredEnergyMaxDynamicSchemaVersionSchema = z.literal(
  EFFECTIVE_REQUIRED_ENERGY_MAX_DYNAMIC_SCHEMA_VERSION,
);
export const EffectiveRequiredEnergyMaxDynamicSchema = DynamicThresholdSchema;
export const effectiveRequiredEnergyMaxDynamicRestrictionShape = {
  effectiveRequiredEnergyMaxDynamic: DynamicThresholdSchema.optional(),
};
