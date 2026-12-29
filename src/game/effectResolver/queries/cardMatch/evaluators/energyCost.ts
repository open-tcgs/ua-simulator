import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { matchesBaseRequiredEnergyBounds } from '@engine/utils';
import { evaluateCardPassives } from '../../evaluatePassiveEffects';
import { findCardContainer } from '../../findCardContainer';
import { getEffectiveEnergyGeneration } from '../../getEffectiveEnergyGeneration';
import { getEffectiveRequiredEnergy } from '../../getEffectiveRequiredEnergy';
import { getPlayerField } from '../../getPlayerField';
import { getTurnPlayerId } from '../../getTurnPlayerId';
import { hasMatchingRequiredEnergy } from '../../hasMatchingRequiredEnergy';
import {
  anyRequiredEnergyProfileMatches,
  getActiveRequiredEnergyProfiles,
  hasRequiredEnergyRestriction,
  isCardInDeckRequirementZone,
  profileMatchesEnergyRestrictions,
} from '../helpers/energyProfiles';
import { logMatchFail } from '../matchLogger';
import type { CardMatchContext } from '../types';

export function checkFulfillsRequiredEnergy(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: { G?: GameState; playerId?: string },
): boolean {
  if (!restrictions.fulfillsRequiredEnergy) return true;
  if (!context.G || !context.playerId) return false;

  const requiredEnergy = getEffectiveRequiredEnergy(context.G, card, context.playerId);
  const field = getPlayerField(context.G, context.playerId);
  if (!hasMatchingRequiredEnergy(context.G, field, context.playerId, card, requiredEnergy)) {
    logMatchFail(card, `fulfillsRequiredEnergy (${requiredEnergy} matching energy required)`);
    return false;
  }
  return true;
}

export function checkCostRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  const { G, playerId, effectiveEnergy } = context;
  if (!checkCombinedRequirementProfileRestrictions(card, r, G, playerId, effectiveEnergy))
    return false;
  if (!checkBaseRequiredEnergyRestrictions(card, r)) return false;
  if (!checkEnergyRestrictions(card, r, G, playerId, effectiveEnergy)) return false;
  if (!checkApRestrictions(card, r, context)) return false;
  if (!checkEnergyGenerationRestrictions(card, r, context.G)) return false;
  return true;
}

export function checkBaseRequiredEnergyRestrictions(
  card: CardInstance,
  r: CardRestrictions,
): boolean {
  if (matchesBaseRequiredEnergyBounds(resolveCardDefinition(card).requiredEnergy, r)) return true;

  logMatchFail(card, `printed required energy ${resolveCardDefinition(card).requiredEnergy} outside specified bounds`);
  return false;
}

export function checkCombinedRequirementProfileRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
  effectiveEnergy?: number,
): boolean {
  if (!r.color || !hasRequiredEnergyRestriction(r)) {
    return true;
  }

  if (anyRequiredEnergyProfileMatches(card, r, G, playerId, effectiveEnergy)) {
    return true;
  }

  logMatchFail(card, 'required-energy profile mismatch');
  return false;
}

export function checkEnergyRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
  effectiveEnergy?: number,
): boolean {
  if (!hasRequiredEnergyRestriction(r)) {
    return true;
  }

  if (
    getActiveRequiredEnergyProfiles(card, G, playerId, effectiveEnergy).some((profile) =>
      profileMatchesEnergyRestrictions(profile, r),
    )
  ) {
    return true;
  }

  const energy =
    effectiveEnergy !== undefined
      ? effectiveEnergy
      : G && playerId
        ? getEffectiveRequiredEnergy(G, card, playerId)
        : resolveCardDefinition(card).requiredEnergy;
  return logEnergyRestrictionMismatch(card, r, energy);
}

function logEnergyRestrictionMismatch(
  card: CardInstance,
  r: CardRestrictions,
  energy: number,
): boolean {
  if (r.energyMax !== undefined && energy > r.energyMax) {
    logMatchFail(card, `energyMax (${energy} > ${r.energyMax})`);
    return false;
  }

  if (r.energyMin !== undefined && energy < r.energyMin) {
    logMatchFail(card, `energyMin (${energy} < ${r.energyMin})`);
    return false;
  }

  return true;
}

export function checkApRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  if (r.apMin === undefined && r.apMax === undefined) return true;

  if (matchesDeckApCost(card, r, context.G)) return true;

  const ap = getApForRestriction(card, context);
  if (r.apMin !== undefined && ap < r.apMin) {
    logMatchFail(card, `apMin (${ap} < ${r.apMin})`);
    return false;
  }
  if (r.apMax !== undefined && ap > r.apMax) {
    logMatchFail(card, `apMax (${ap} > ${r.apMax})`);
    return false;
  }
  return true;
}

function matchesDeckApCost(card: CardInstance, r: CardRestrictions, G?: GameState): boolean {
  const alternate = resolveCardDefinition(card).alternateDeckApCost;
  if (!G || alternate === undefined) return false;
  return (
    (r.apMin === undefined || alternate >= r.apMin) &&
    (r.apMax === undefined || alternate <= r.apMax) &&
    isCardInDeckRequirementZone(G, card)
  );
}

function getApForRestriction(card: CardInstance, context: CardMatchContext): number {
  const { G, actionType } = context;
  if (actionType !== 'playCard' || !G) return resolveCardDefinition(card).apCost;
  const controllerId =
    context.cardOwnerId ?? findCardContainer(G, card.gameCardId)?.playerId ?? context.playerId;
  if (!controllerId) return resolveCardDefinition(card).apCost;

  // Effect plays compare the card's current AP, including its own passive reduction.
  const { playCostReduction } = evaluateCardPassives(
    G,
    card,
    controllerId,
    getTurnPlayerId(G, context) ?? G.turnPlayerId,
    ['reducePlayCost'],
  );
  return Math.max(0, resolveCardDefinition(card).apCost - playCostReduction.ap);
}

export function checkEnergyGenerationRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
): boolean {
  if (
    r.baseEnergyGenerationMax !== undefined &&
    resolveCardDefinition(card).energyGeneration > r.baseEnergyGenerationMax
  ) {
    logMatchFail(card, 'baseEnergyGenerationMax');
    return false;
  }
  if (!checkEffectiveGenerationMax(card, r.effectiveEnergyGenerationMax, G)) return false;
  if (r.energyGenerationMax === undefined) return true;
  // This threshold used the stored generation, which included legacy permanent gains.
  const permanent =
    G?.fieldEffects?.reduce((total, effect) => {
      if (
        effect.type === 'resolvedCardAttribute' &&
        effect.attribute === 'energyGeneration' &&
        effect.duration === 'permanent' &&
        effect.targetCardId === card.gameCardId
      ) {
        return total + effect.amount;
      }
      return total;
    }, 0) ?? 0;
  const generation = (resolveCardDefinition(card).energyGeneration ?? 0) + permanent;
  if (generation > r.energyGenerationMax) {
    logMatchFail(card, `energyGenerationMax (${generation} > ${r.energyGenerationMax})`);
    return false;
  }
  return true;
}

function checkEffectiveGenerationMax(card: CardInstance, max?: number, G?: GameState): boolean {
  if (max === undefined) return true;
  const owner = G && findCardContainer(G, card.gameCardId)?.playerId;
  const generation =
    G && owner ? getEffectiveEnergyGeneration(G, card, owner) : (resolveCardDefinition(card).energyGeneration ?? 0);
  if (generation <= max) return true;
  logMatchFail(card, `effectiveEnergyGenerationMax (${generation} > ${max})`);
  return false;
}
