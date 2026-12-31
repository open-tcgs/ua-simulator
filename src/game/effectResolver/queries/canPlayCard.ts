import { resolveCardDefinition,  getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { CardInstance, Field, GameState } from '@core-types';
import { logger } from '@engine/utils';
import { getEffectivePlayCost, type PlayCostResult } from './getEffectivePlayCost';
import { checkPlayRestrictions } from './checkPlayRestrictions';
import { isNamedAbilityUsed } from './isNamedAbilityUsed';
import { canAffordCost } from './canAffordCost';
import { isRaidPrerequisitesMet } from './checkRaidPrerequisites';
import { hasRaidTargets } from './hasRaidTargets';
import { canEnterFieldZone } from './canEnterFieldZone';
import { hasMatchingRequiredEnergy } from './hasMatchingRequiredEnergy';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { getRequiredTargetCandidates } from './targetSelectionMinimum';
import { hasLegalOpeningTarget, reserveTargetingAp } from './openingTargetAdmission';

interface CostOverrides {
  ignoreEnergy?: boolean;
  ignoreAp?: boolean;
  sourceZone?: string;
  playAsRaid?: boolean;
  playMode?: 'normal' | 'effect';
  raidBaseCardId?: string;
}

interface IgnoredCosts {
  ignoreEnergy: boolean;
  ignoreAp: boolean;
}

function resolveIgnoredCosts(G: GameState, overrides?: CostOverrides): IgnoredCosts {
  return {
    ignoreEnergy: overrides?.ignoreEnergy ?? G.pendingPlayCard?.ignoreEnergy ?? false,
    ignoreAp: overrides?.ignoreAp ?? G.pendingPlayCard?.ignoreAp ?? false,
  };
}

function validatePlayResources(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  { apCost, energyCost }: PlayCostResult,
  ignoredCosts: IgnoredCosts,
): boolean {
  const apCostMet = ignoredCosts.ignoreAp || apCost <= field.apAvailable;
  const energyCostMet =
    ignoredCosts.ignoreEnergy || hasMatchingRequiredEnergy(G, field, playerId, card, energyCost);

  if (!apCostMet) {
    logger.debug(
      `[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Insufficient AP (Cost: ${apCost}, Available: ${field.apAvailable})`,
    );
  }
  if (!energyCostMet) {
    logger.debug(
      `[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Insufficient matching energy (Player: ${playerId}, Required: ${energyCost} ${resolveCardDefinition(card).color})`,
    );
  }
  return apCostMet && energyCostMet;
}

function resolveSourceZone(
  G: GameState,
  card: CardInstance,
  overrides?: CostOverrides,
): string | undefined {
  if (overrides?.sourceZone) {
    return overrides.sourceZone;
  }
  return G.pendingPlayCard?.cardId === card.gameCardId ? G.pendingPlayCard.fromZone : undefined;
}

function isHandPlayPrevented(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
): boolean {
  if (sourceZone !== 'hand') return false;
  return (
    (G.turnHistory.handPlayPreventedPlayers ?? []).includes(playerId) ||
    G.fieldEffects.some(
      (effect) =>
        effect.type === 'playRestriction' &&
        effect.playerId === playerId &&
        (!effect.cardType || effect.cardType === resolveCardDefinition(card).type),
    )
  );
}

function isNamedEventUsePrevented(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
): boolean {
  if ((sourceZone !== 'hand' && sourceZone !== 'removal') || resolveCardDefinition(card).type !== 'event') {
    return false;
  }

  return getPrintedAbilities(card).some(
    (ability) =>
      ability.timing === 'onPlayed' &&
      !!ability.namedOPT &&
      isNamedAbilityUsed(G, playerId, ability.namedOPT),
  );
}

function canAffordEventUseCosts(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
): boolean {
  if ((sourceZone !== 'hand' && sourceZone !== 'removal') || resolveCardDefinition(card).type !== 'event') return true;

  return getPrintedAbilities(card)
    .filter((ability) => ability.timing === 'onPlayed' && ability.cost?.restTarget)
    .every((ability) => canAffordCost(G, ability.cost!, card.gameCardId, playerId));
}

function hasRequiredEventTargets(
  G: GameState,
  card: CardInstance,
  playerId: string,
  apCost: number,
  ignoreAp: boolean,
  sourceZone: string | undefined,
): boolean {
  if (resolveCardDefinition(card).type !== 'event') return true;
  const context = {
    playerId,
    turnPlayerId: G.activeResolution?.turnPlayerId ?? playerId,
    sourceCardId: card.gameCardId,
    proposedPlaySourceZone: sourceZone,
  };
  // A targeting tax is paid after the Event itself, so it can only use the remaining AP.
  const targetingState = reserveTargetingAp(G, playerId, ignoreAp ? 0 : apCost);

  return getPrintedAbilities(card).every(
    (ability) =>
      ability.timing !== 'onPlayed' ||
      (hasLegalOpeningTarget(targetingState, ability, card.gameCardId, context) &&
        ability.actions.every(
          (action) =>
            action.type !== 'sideline' ||
            !action.requiresTargetOnEventPlay ||
            getValidTargetsForAction(targetingState, action, playerId, card.gameCardId, context)
              .length >= getRequiredTargetCandidates(action, ability),
        )),
  );
}

function isPlayPermittedByPreconditions(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone?: string,
): boolean {
  if (isHandPlayPrevented(G, card, playerId, sourceZone)) {
    logger.debug(`[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Hand plays are prevented this turn`);
    return false;
  }

  if (isNamedEventUsePrevented(G, card, playerId, sourceZone)) {
    logger.debug(
      `[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Named event use already consumed this turn`,
    );
    return false;
  }

  if (!canAffordEventUseCosts(G, card, playerId, sourceZone)) {
    logger.debug(`[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Event use cost is not affordable`);
    return false;
  }

  return true;
}

function checkRaidPrerequisites(
  G: GameState,
  card: CardInstance,
  playerId: string,
  overrides?: CostOverrides,
): boolean {
  if (!overrides?.playAsRaid || !resolveCardDefinition(card).keywords?.raid?.raidPrerequisites?.length) {
    return true;
  }

  const prereqsMet = isRaidPrerequisitesMet(G, card, playerId);
  if (!prereqsMet) {
    logger.debug(`[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Raid prerequisites not met`);
  }
  return prereqsMet;
}

function requiresRaidBaseSelection(overrides?: CostOverrides): boolean {
  return !!overrides?.playAsRaid && overrides.raidBaseCardId === undefined;
}

function canRaidOnAnyBase(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  overrides?: CostOverrides,
): boolean {
  return hasRaidTargets(field, card, { G, playerId }).some((base) => {
    const zone = field.frontLine.includes(base) ? 'frontLine' : 'energyLine';
    return (
      canEnterFieldZone(G, card, playerId, zone) &&
      canPlayCard(G, field, card, playerId, {
        ...overrides,
        raidBaseCardId: base.gameCardId,
      })
    );
  });
}

export function canUseEventFromHandByEffect(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  ignoreEnergy = false,
): boolean {
  return canPlayCard(G, field, card, playerId, {
    sourceZone: 'hand',
    playMode: 'effect',
    ignoreAp: true,
    ignoreEnergy,
  });
}

export const canPlayCard = (
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  overrides?: CostOverrides,
  quotedCost?: PlayCostResult,
): boolean => {
  if (requiresRaidBaseSelection(overrides)) {
    return canRaidOnAnyBase(G, field, card, playerId, overrides);
  }
  const sourceZone = resolveSourceZone(G, card, overrides);
  if (!isPlayPermittedByPreconditions(G, card, playerId, sourceZone)) {
    return false;
  }

  const cost =
    quotedCost ??
    getEffectivePlayCost(
      G,
      card,
      playerId,
      sourceZone,
      overrides?.playAsRaid ? 'raid' : 'play',
      overrides?.raidBaseCardId,
    );
  const ignoredCosts = resolveIgnoredCosts(G, overrides);

  if (!validatePlayResources(G, field, card, playerId, cost, ignoredCosts)) {
    return false;
  }
  if (!hasRequiredEventTargets(G, card, playerId, cost.apCost, ignoredCosts.ignoreAp, sourceZone)) {
    return false;
  }

  const restrictionsMet = checkPlayRestrictions(G, card, playerId, 'any', overrides);
  if (!restrictionsMet) {
    logger.debug(`[REJECT] ${resolveCardDefinition(card).name} (${card.gameCardId}): Play restrictions not met`);
    return false;
  }

  return checkRaidPrerequisites(G, card, playerId, overrides);
};
