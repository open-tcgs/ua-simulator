import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, CardAbility, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { logger } from '@engine/utils';
import { isAbilitySuppressed } from './isAbilitySuppressed';
import { getGameCardId, isCardAbilitiesSuppressed } from '../../selectors/cardRuntime';
import { hasActionField } from './actionLike';

/**
 * Determines if a specific ability on a card should trigger given a TriggerContext.
 * Pure query function.
 */
export function shouldTriggerAbility(
  card: CardInstance,
  ability: CardAbility,
  context: TriggerContext,
  G?: GameState,
  suppressionBasis: 'all' | 'snapshot' = 'all',
): boolean {
  if (isAbilitySuppressed(card, ability, G, suppressionBasis)) {
    logger.debug(
      `[TRIGGER] ${resolveCardDefinition(card).name} ability ${ability.id} suppressed (suppressed=${isCardAbilitiesSuppressed(card, G)}, passive=${!!ability.passive})`,
    );
    return false;
  }
  if (ability.passive || !isEligibleCapturedObserver(card, ability, context)) return false;
  if (!matchesSourceCardLock(card, context)) {
    logger.debug(
      `[TRIGGER] ${resolveCardDefinition(card).name} ability ${ability.id} skipped - sourceCardId lock mismatch`,
    );
    return false;
  }
  if (!matchesTriggeringCardCondition(card, ability, context)) {
    logger.debug(
      `[TRIGGER] ${resolveCardDefinition(card).name} ability ${ability.id} skipped - triggering card condition mismatch (source=${getGameCardId(card)}, triggering=${context.triggeringCardId})`,
    );
    return false;
  }
  if (!matchesSidelinedOrigin(ability, context)) {
    logger.debug(
      `[TRIGGER] ${resolveCardDefinition(card).name} ability ${ability.id} skipped - onSidelined does not allow previous zone ${context.previousZone}`,
    );
    return false;
  }

  return true;
}

function isEligibleCapturedObserver(
  card: CardInstance,
  ability: CardAbility,
  context: TriggerContext,
): boolean {
  const origin = context.raidObserverOrigin;
  return (
    ability.timing !== 'onPlayed' ||
    origin?.cardId !== card.gameCardId ||
    origin.abilityIds.includes(ability.id)
  );
}

function matchesSourceCardLock(card: CardInstance, context: TriggerContext): boolean {
  if (context.sourceCardId && getGameCardId(card) !== context.sourceCardId) {
    return false;
  }
  return true;
}

function matchesSidelinedOrigin(ability: CardAbility, context: TriggerContext): boolean {
  if (ability.timing !== 'onSidelined') return true;

  const isLeavingSideline =
    context.previousZone === 'sidelined' && context.destinationZone !== 'sidelined';
  const isFieldZone = context.previousZone === 'frontLine' || context.previousZone === 'energyLine';
  const requiresExplicitOrigin =
    (context.previousZone !== undefined && !isFieldZone) || isLeavingSideline;
  if (!requiresExplicitOrigin) return true;

  return (ability.conditions ?? []).some((condition) => {
    if (
      condition.type === 'zoneCheck' &&
      condition.checkProperty === 'previousZone' &&
      condition.value === context.previousZone
    ) {
      return true;
    }

    return (
      context.previousZone === 'hand' &&
      condition.type === 'triggerReason' &&
      condition.value === 'fromHand'
    );
  });
}

function matchesTriggeringCardCondition(
  card: CardInstance,
  ability: CardAbility,
  context: TriggerContext,
): boolean {
  if (!context.triggeringCardId) return true;

  const isTriggeringCard = getGameCardId(card) === context.triggeringCardId;
  const { conditionalTrigger, conditionalNotTrigger } = getTriggerConditions(ability);

  if (isTriggeringCard) {
    // It's the triggering card itself. Skip if the ability is strictly for others.
    if (conditionalNotTrigger && !conditionalTrigger) return false;
  } else {
    // It's another card on the field. Only trigger if it explicitly wants to observe others.
    if (!conditionalNotTrigger && !isExplicitObserverAbility(ability, conditionalTrigger)) {
      return false;
    }
  }

  return true;
}

function getTriggerConditions(ability: CardAbility) {
  const canonicalConditions = ability.conditions ?? [];

  const hasCondition = (type: 'isSource' | 'isNotSource') =>
    canonicalConditions.some((condition) => condition.type === type);

  const conditionalTrigger = hasCondition('isSource');

  const conditionalNotTrigger =
    hasCondition('isNotSource') ||
    ability.actions.some(
      (a) =>
        (!hasActionField(a, 'target') || !a.target || a.target === 'self') &&
        hasActionField(a, 'restrictions') &&
        a.restrictions?.excludeSource,
    );

  return { conditionalTrigger, conditionalNotTrigger };
}

function isExplicitObserverAbility(ability: CardAbility, conditionalTrigger: boolean): boolean {
  if (conditionalTrigger) return false;
  if (ability.timing === 'onLineMoved') {
    return (ability.conditions ?? []).some((condition) => condition.type === 'lineMovementEvent');
  }
  if (ability.timing === 'onAttackEnd') {
    return (ability.conditions ?? []).some(
      (condition) =>
        condition.type === 'triggeringCardMatch' && condition.attackingPlayer === 'self',
    );
  }
  return false;
}
