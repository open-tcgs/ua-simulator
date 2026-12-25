import { getPrintedAbilities } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState, TriggerType } from '@core-types';
import { getPrintedAbilityTiming } from '@engine/utils';
import { getAllAbilities, isCardAbilitiesSuppressed } from '../../../../selectors/cardRuntime';
import { isAbilitySuppressed } from '../../isAbilitySuppressed';
import { findCardContainer } from '../../findCardContainer';
import { logMatchFail } from '../matchLogger';

function hasTriggerFilter(r: CardRestrictions): boolean {
  return r.hasAnyTrigger !== undefined || !!r.hasTriggerType || !!r.excludeTriggerTypes?.length;
}

function triggerIdentityZone(card: CardInstance, G: GameState) {
  const container = findCardContainer(G, card.gameCardId);
  return container?.zone === 'deckWindow'
    ? Object.values(G.activeResolution?.deckWindows ?? {}).find((window) =>
        window.cards.some((candidate) => candidate.gameCardId === card.gameCardId),
      )?.sourceZone
    : container?.zone;
}

function treatsAsNoTrigger(card: CardInstance, G?: GameState): boolean {
  if (!G || !getPrintedAbilities(card).some((ability) => ability.treatAsNoTrigger)) return false;
  const zone = triggerIdentityZone(card, G);
  if (zone !== 'hand' && zone !== 'deck') return false;
  return getPrintedAbilities(card).some(
    (ability) =>
      ability.treatAsNoTrigger?.zones.includes(zone) &&
      !isAbilitySuppressed(card, ability, G, 'card'),
  );
}

export function checkTriggerRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
): boolean {
  if (!checkPrintedAbilityTimingRestriction(card, r)) return false;
  if (!hasTriggerFilter(r)) return true;
  if (treatsAsNoTrigger(card, G)) return !r.hasAnyTrigger && !r.hasTriggerType;

  return matchesUsableTriggers(card, r, G);
}

function matchesUsableTriggers(card: CardInstance, r: CardRestrictions, G?: GameState): boolean {
  if (r.excludeTriggerTypes?.length) {
    const excludedTrigger = findExcludedTriggerType(card, r.excludeTriggerTypes, G);

    if (excludedTrigger) {
      logMatchFail(card, `excludeTriggerTypes (${excludedTrigger} found)`);
      return false;
    }
  }

  if (r.hasAnyTrigger !== undefined) {
    const hasTrigger = hasUsableTriggerAbility(card, G);
    if (hasTrigger !== r.hasAnyTrigger) {
      logMatchFail(card, `hasAnyTrigger (expected ${r.hasAnyTrigger}, got ${hasTrigger})`);
      return false;
    }
  }

  if (!r.hasTriggerType) return true;
  if (isCardAbilitiesSuppressed(card, G)) {
    logMatchFail(card, `hasTriggerType (abilities suppressed)`);
    return false;
  }
  const abilities = getAllAbilities(card, G);
  const matches = abilities.some(
    (a) => !isAbilitySuppressed(card, a, G, 'card') && a.triggerType === r.hasTriggerType,
  );
  if (!matches) {
    logMatchFail(card, `hasTriggerType (${r.hasTriggerType} not found)`);
    return false;
  }
  return true;
}

export function checkPrintedAbilityTimingRestriction(
  card: CardInstance,
  r: CardRestrictions,
): boolean {
  if (!r.hasPrintedAbilityTiming) return true;

  const timings = Array.isArray(r.hasPrintedAbilityTiming)
    ? r.hasPrintedAbilityTiming
    : [r.hasPrintedAbilityTiming];
  const matches = getPrintedAbilities(card).some((ability) => {
    const timing = getPrintedAbilityTiming(ability);
    return timing !== undefined && timings.includes(timing);
  });

  if (!matches) {
    logMatchFail(card, `hasPrintedAbilityTiming (${timings.join(',')} not found)`);
    return false;
  }

  return true;
}

export function hasUsableTriggerAbility(card: CardInstance, G?: GameState): boolean {
  if (isCardAbilitiesSuppressed(card, G)) {
    return false;
  }
  const abilities = getAllAbilities(card, G);
  return abilities.some(
    (a) =>
      !isAbilitySuppressed(card, a, G, 'card') && (!!a.triggerType || a.timing === 'onTrigger'),
  );
}

export function findExcludedTriggerType(
  card: CardInstance,
  excludedTypes: TriggerType[],
  G?: GameState,
): TriggerType | undefined {
  return getAllAbilities(card, G).find(
    (ability) =>
      !isAbilitySuppressed(card, ability, G, 'card') &&
      ability.triggerType &&
      excludedTypes.includes(ability.triggerType),
  )?.triggerType;
}
