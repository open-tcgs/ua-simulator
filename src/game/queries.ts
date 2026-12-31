export { hiddenCardBack } from './privateLookView';
import type { CardInstance, GameState } from '@core-types';
import {
  canAutomaticallyReadyCard as canAutomaticallyReadyCardInternal,
  canReadyCard as canReadyCardInternal,
} from './effectResolver/automaticReady';

/** Read-only wrapper that never mutates `G.fieldEffects` when ignoring expired ready locks. */
export function canAutomaticallyReadyCard(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  phase: 'start' | 'end',
): boolean {
  return canAutomaticallyReadyCardInternal({ ...G }, card, ownerId, phase);
}

/** Read-only wrapper that never mutates `G.fieldEffects` when ignoring expired ready locks. */
export function canReadyCard(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  actorId?: string,
): boolean {
  return canReadyCardInternal({ ...G }, card, ownerId, actorId);
}
export { liveSuppressionDescriptors } from './effectResolver/passiveFieldEffects/abilitySuppression';
export {
  hasEquivalentLiveKeywordRemoval,
  liveKeywordRemovalEffects,
} from './effectResolver/passiveFieldEffects/keywordRemoval';
export {
  getCantBeBlockedBpMax,
  getCantBeBlockedBpMin,
  getCantBeBlockedEnergyMin,
  getEffectiveMergedKeywordValues,
  hasForceBlock,
  hasMustBlockIfAble,
} from './effectResolver/queries/cardKeywords';
export { conditionsMet } from './effectResolver/queries/conditions';
export { evaluateCardPassives } from './effectResolver/queries/evaluatePassiveEffects';
export { findCardContainer } from './effectResolver/queries/findCardContainer';
export { getDamageValue } from './effectResolver/queries/getDamageValue';
export { getEffectiveEnergyGeneration } from './effectResolver/queries/getEffectiveEnergyGeneration';
export { getEffectiveRequiredEnergy } from './effectResolver/queries/getEffectiveRequiredEnergy';
export { getPlayerAttackCount } from './effectResolver/queries/getPlayerAttackCount';
export { getPowerBreakdown } from './effectResolver/queries/getPower';
export { hasCombatReplacementRestriction } from './effectResolver/queries/hasCombatReplacementRestriction';
export {
  isAbilitySuppressed,
  isLiveFieldSourceSuppressed,
} from './effectResolver/queries/isAbilitySuppressed';
export { isImmobileLineMovement } from './effectResolver/queries/isImmobileLineMovement';
export { getActiveProtectionRulesForTarget } from './effectResolver/queries/isTargetProtected';
export { isTimingActive } from './effectResolver/queries/liveEffectProviders';
export { matchesFieldEffectTarget } from './effectResolver/queries/matchesFieldEffectTarget';
export { matchesRestrictions } from './effectResolver/queries/matchesRestrictions';
export {
  findCardAbilityById,
  getAllAbilities,
  getGrantedAbilities,
  isCardAbilitiesSuppressed,
  isCardBaseSuppressed,
} from './selectors/cardRuntime';
export {
  findPrintedAbilityById,
  getPrintedAbilities,
  installCardDefinitionLookup,
  optionalCardDefinition,
  resolveCardDefinition,
  resolveDefinitionAbility,
  withCardDefinitions,
} from './selectors/cardDefinitionResolver';
