import { z } from 'zod';
import {
  TriggerSubstitutionSchema,
  CardChoiceSchema,
  GrantedAbilityValueSchema,
  CardAbilitySchema,
  CanonicalEffectActionSchema,
} from './schemas';
import { TopDeckAction } from './deckWindow';
import { RaidTopSidelineReplacementActionSchema } from './replacementEffect';

export type RaidTopSidelineReplacementAction = z.infer<
  typeof RaidTopSidelineReplacementActionSchema
>;
export type CanonicalEffectAction =
  | z.infer<typeof CanonicalEffectActionSchema>
  | RaidTopSidelineReplacementAction;
export type TriggerSubstitution = z.infer<typeof TriggerSubstitutionSchema>;
export type CardChoice = z.infer<typeof CardChoiceSchema>;
export type GrantedAbilityValue = z.infer<typeof GrantedAbilityValueSchema>;
export type CardAbility = z.infer<typeof CardAbilitySchema>;
// CardAbilitySchema is recursive and is the runtime ingress for actions. Keep
// the public resolver action type aligned with that parsed action union rather
// than separately re-inferring the canonical branch, which can drift when a
// nested discriminated action family gains a strict variant.
export type EffectAction = CanonicalEffectAction | TopDeckAction;
