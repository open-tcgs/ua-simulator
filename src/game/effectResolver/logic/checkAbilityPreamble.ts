import { CardAbility, CardCondition, GameState } from '@core-types';
import { ResolutionResult, TriggerContext } from '../types';
import { logger } from '@engine/utils';
import {
  conditionsMet,
  isNamedAbilityUsed,
  isCardInValidZoneForAbility,
  findCardById,
  findCardContainer,
} from '../queries';
import { payCost } from '../mutators/payCost';
import { markAbilityUsed } from '../mutators/markAbilityUsed';
import { getAbilityPaymentOptions } from './triggerAbility/applyAbilityReplacements';

export type CheckAbilityPreambleOptions = {
  isTriggerCollection?: boolean;
};

export function checkAbilityPreamble(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  dryRun: boolean = false,
  context?: TriggerContext,
  selectedCardId?: string | string[],
  options?: CheckAbilityPreambleOptions,
): boolean | ResolutionResult {
  if (!ability) return false;

  // 0. Validate Zone
  if (!isCardInValidZoneForAbility(G, ability, sourceCardId, context)) {
    logger.debug(`[DEBUG] checkAbilityPreamble: Invalid zone for ${ability.id}`);
    return false;
  }

  // 1. Validate OPT (Once Per Turn)
  if (!isOPTValid(G, ability, playerId, dryRun)) {
    logger.debug(`[DEBUG] checkAbilityPreamble: OPT INVALID for ${ability.id}`);
    return false;
  }

  // 2. Validate Conditions
  if (
    !areConditionsMet(
      G,
      ability,
      sourceCardId,
      playerId,
      dryRun,
      context,
      options?.isTriggerCollection,
    )
  ) {
    logger.debug(`[DEBUG] checkAbilityPreamble: Conditions NOT met for ${ability.id}`);
    return false;
  }

  // 3. Handle Cost
  const costResult = isCostPaid(G, ability, sourceCardId, playerId, dryRun, selectedCardId);
  if (costResult === false) {
    logger.debug(`[DEBUG] checkAbilityPreamble: Cost NOT paid for ${ability.id}`);
    return false;
  }
  if (costResult !== true) {
    return costResult;
  }

  // 4. Mark as used and return
  return finalizePreambleSuccess(G, ability, playerId, dryRun);
}

function finalizePreambleSuccess(
  G: GameState,
  ability: CardAbility,
  playerId: string,
  dryRun: boolean,
): boolean {
  if (!dryRun && !ability.namedTurnLimit) {
    logger.debug(
      `[DEBUG] checkAbilityPreamble: Marking used for ${ability.id}, namedOPT=${ability.namedOPT}`,
    );
    markAbilityUsed(G, ability, playerId);
  }
  return true;
}

function isOPTValid(
  G: GameState,
  ability: CardAbility,
  playerId: string,
  dryRun: boolean,
): boolean {
  if (ability.oncePerTurn && G.turnHistory.usedAbilities.includes(ability.id)) {
    if (dryRun) logger.debug(`[REJECT] Ability ${ability.id}: Once Per Turn already used`);
    return false;
  }
  const key = ability.namedTurnLimit?.key ?? ability.namedOPT;
  if (key && isNamedAbilityUsed(G, playerId, key, ability.namedTurnLimit?.maxUses)) {
    if (dryRun)
      logger.debug(
        `[REJECT] Ability ${ability.id}: Named ability ${key} has reached its turn limit for player ${playerId}`,
      );
    return false;
  }
  return true;
}

function isPositiveFrontLineSelfZoneCheck(condition: CardCondition): boolean {
  if (condition.type !== 'zoneCheck') return false;
  return (
    condition.value === 'frontLine' &&
    !condition.checkProperty &&
    (!condition.operator || condition.operator === '==') &&
    condition.count === undefined &&
    (!condition.targetField || condition.targetField === 'self')
  );
}

function shouldDeferFrontLineCheckAtCollection(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  if (ability.timing !== 'onPlayed') return false;

  const card = findCardById(G, sourceCardId);
  if (!card?.isRaided) return false;

  const container = findCardContainer(G, sourceCardId);
  if (container?.zone !== 'energyLine') return false;

  const conditions = ability.conditions ?? [];
  const hasFrontLineCheck = conditions.some(isPositiveFrontLineSelfZoneCheck);
  if (!hasFrontLineCheck) return false;

  const otherConditions = conditions.filter((c) => !isPositiveFrontLineSelfZoneCheck(c));
  return conditionsMet(G, { conditions: otherConditions }, sourceCardId, playerId, context);
}

function shouldDeferRaidTriggerEnergyCheckAtCollection(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  if (ability.timing !== 'onTrigger') return false;
  const isRaid = ability.triggerType === 'raid' || ability.actions?.some((a) => a.type === 'raid');
  if (!isRaid) return false;

  const conditions = ability.conditions ?? [];
  const otherConditions = conditions.filter((c) => c.type !== 'energyCheck');
  if (otherConditions.length === conditions.length) return false;

  return conditionsMet(G, { conditions: otherConditions }, sourceCardId, playerId, context);
}

function areConditionsMet(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  dryRun: boolean,
  context?: TriggerContext,
  isTriggerCollection?: boolean,
): boolean {
  if (conditionsMet(G, ability, sourceCardId, playerId, context)) {
    return true;
  }

  if (
    isTriggerCollection &&
    (shouldDeferFrontLineCheckAtCollection(G, ability, sourceCardId, playerId, context) ||
      shouldDeferRaidTriggerEnergyCheckAtCollection(G, ability, sourceCardId, playerId, context))
  ) {
    return true;
  }

  if (dryRun) logger.debug(`[REJECT] Ability ${ability.id}: Conditions not met`);
  return false;
}

function isCostPaid(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  dryRun: boolean,
  selectedCardId?: string | string[],
): boolean | ResolutionResult {
  const result = handleAbilityCost(G, ability, sourceCardId, playerId, dryRun, selectedCardId);
  if (!result) {
    if (dryRun) logger.debug(`[REJECT] Ability ${ability.id}: Cost payment failed`);
    return false;
  }
  return result;
}

function handleAbilityCost(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  dryRun: boolean,
  selectedCardId?: string | string[],
): boolean | ResolutionResult {
  if (!dryRun || ability.timing !== 'activateMain' || !ability.cost?.ap) {
    return payCost(G, ability.cost, sourceCardId, playerId, selectedCardId, dryRun);
  }

  const sourceCard = findCardById(G, sourceCardId);
  if (!sourceCard) return payCost(G, ability.cost, sourceCardId, playerId, selectedCardId, true);

  const costs = getAbilityPaymentOptions(G, sourceCard, ability, playerId);
  return costs.some(
    (cost) => payCost(G, cost, sourceCardId, playerId, selectedCardId, true) === true,
  );
}
