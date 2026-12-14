import { AbilityTimingSchema, TriggerTypeSchema } from '../abilities';
import { AbilityCostSchema } from '../abilities/cost';
import { CardConditionSchema } from '../rules/conditions';
import { CardRestrictionsSchema } from '../rules/restrictions';
import { EffectDurationSchema } from './duration';
import { CombatRestrictionSchema } from './abilityShared';
import { TopDeckActionSchema } from './deckWindow';
import { createActionAbilitySchemas } from './abilitySchema';
import { ProtectionRuleSchema } from '../rules/protection';

export const {
  TriggerSubstitutionSchema,
  CardChoiceSchema,
  GrantedAbilityValueSchema,
  CardAbilitySchema,
  CanonicalEffectActionSchema,
  EffectActionSchema,
} = createActionAbilitySchemas({
  AbilityCostSchema,
  AbilityTimingSchema,
  CardConditionSchema,
  CardRestrictionsSchema,
  CombatRestrictionSchema,
  EffectDurationSchema,
  ProtectionRuleSchema,
  TopDeckActionSchema,
  TriggerTypeSchema,
});
