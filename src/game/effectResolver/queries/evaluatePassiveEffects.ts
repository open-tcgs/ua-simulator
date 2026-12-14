import {
  CardInstance,
  GameState,
  Keyword,
  PlayCostReductionScope,
  RequiredEnergyReductionScope,
} from '@core-types';
import { logger } from '@engine/utils';
import { matchesRestrictions } from './matchesRestrictions';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getEffectiveCount } from './getEffectiveCount';
import { findCardById } from './findCardById';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { AbilityAction, AbilityActionType, hasActionField } from './actionLike';
import { liveEffectProviders } from './liveEffectProviders';
import { isLiveFieldEnergyAction } from './fieldEnergyAuras';

export { getPassiveAbilities, isTimingActive } from './liveEffectProviders';

export interface KeywordGrant {
  keyword: Keyword;
  value: number;
  conditionMet: boolean;
}

export interface PassiveEffectResult {
  bpBonus: number;
  energyReduction: number;
  playCostReduction: { ap: number; energy: number };
  energyGeneration: number;
  keywords: KeywordGrant[];
  generateEnergyFromFrontLine: boolean;
  extraDrawCostReduction: number;
}

/**
 * Handles BP-related passive actions.
 */
function applyBPAction(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
  result: PassiveEffectResult,
): void {
  if (action.type === 'modifyBP' && (action.target === 'self' || !action.target)) {
    const val = Number(getEffectiveActionValue(G, action, sourceCardId, playerId) || 0);
    result.bpBonus += val;
    logger.debug(`[PASSIVE-AUDIT] BP Bonus: ${val} from action ${action.type}`);
  }
}

function requiredEnergyActionApplies(
  action: AbilityAction,
  sourceCard: CardInstance,
  requiredEnergyScope: RequiredEnergyReductionScope,
): boolean {
  if (action.type !== 'reduceRequiredEnergy') return true;
  if (action.appliesTo && !action.appliesTo.includes(requiredEnergyScope)) return false;
  return true;
}

/**
 * Handles energy-related passive actions.
 */
function applyEnergyAction(
  G: GameState,
  action: AbilityAction,
  sourceCard: CardInstance,
  sourceCardId: string,
  playerId: string,
  result: PassiveEffectResult,
  requiredEnergyScope: RequiredEnergyReductionScope,
): void {
  if (!requiredEnergyActionApplies(action, sourceCard, requiredEnergyScope)) return;

  if (action.type === 'gainEnergyGeneration') {
    const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
    result.energyGeneration += Number(value !== undefined ? value : 1);
    return;
  }

  if (action.type === 'reduceRequiredEnergy' && (action.target === 'self' || !action.target)) {
    const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
    result.energyReduction += Number(value !== undefined ? value : 1);
  }
}

function applyPlayCostAction(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
  result: PassiveEffectResult,
  scope: PlayCostReductionScope,
): void {
  if (!isSelfPlayCostReductionForScope(action, scope)) return;

  const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;

  const reduction = value as { ap?: number; energy?: number };
  result.playCostReduction.ap += reduction.ap ?? 0;
  result.playCostReduction.energy += reduction.energy ?? 0;
}

function isSelfPlayCostReductionForScope(
  action: AbilityAction,
  scope: PlayCostReductionScope,
): action is Extract<AbilityAction, { type: 'reducePlayCost' }> {
  if (action.type !== 'reducePlayCost') return false;
  return (
    (!action.target || action.target === 'self') &&
    (!action.appliesTo || action.appliesTo.includes(scope))
  );
}

function applyExtraDrawCostAction(action: AbilityAction, result: PassiveEffectResult): void {
  if (action.type === 'reduceExtraDrawCost' && (!action.target || action.target === 'self')) {
    result.extraDrawCostReduction += action.amount ?? 1;
  }
}

/**
 * Handles keyword-related passive actions.
 */
function applyKeywordAction(
  G: GameState,
  action: AbilityAction,
  sourceCardId: string,
  playerId: string,
  result: PassiveEffectResult,
): void {
  if (action.type === 'gainKeyword') {
    const value = getEffectiveActionValue(G, action, sourceCardId, playerId);
    const count = getEffectiveCount(G, action, sourceCardId, playerId);
    result.keywords.push({
      keyword: value as Keyword,
      value: typeof count === 'number' ? count : 1,
      conditionMet: true,
    });
  }
}

/**
 * Handles front-line energy related passive actions.
 */
function applyFrontLineEnergyAction(action: AbilityAction, result: PassiveEffectResult): void {
  if (action.type === 'generateEnergyFromFrontLine') {
    result.generateEnergyFromFrontLine = true;
  }
}

/**
 * Applies a single passive action to the result object.
 */
function applyActionToResult(
  G: GameState,
  action: AbilityAction,
  sourceCard: CardInstance,
  sourceCardId: string,
  playerId: string,
  result: PassiveEffectResult,
  requiredEnergyScope: RequiredEnergyReductionScope,
  playCostScope: PlayCostReductionScope,
): void {
  // Check action-level restrictions for self-targeting passive effects.
  // Targetless actions (global auras) are also checked against the source:
  // restrictions such as excludeSource must be honored on the self path.
  if (!hasActionField(action, 'target') || action.target === 'self' || !action.target) {
    const card = findCardById(G, sourceCardId);
    if (card) {
      const r = getEffectiveRestrictions(G, action, sourceCardId, playerId);
      if (!matchesRestrictions(card, r, { G, sourceCardId })) return;
    }
  }

  applyBPAction(G, action, sourceCardId, playerId, result);
  applyEnergyAction(G, action, sourceCard, sourceCardId, playerId, result, requiredEnergyScope);
  applyPlayCostAction(G, action, sourceCardId, playerId, result, playCostScope);
  applyExtraDrawCostAction(action, result);
  applyKeywordAction(G, action, sourceCardId, playerId, result);
  applyFrontLineEnergyAction(action, result);
}

/**
 * Evaluates a single card's own passive abilities that affect itself.
 */
export function evaluateCardPassives(
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId?: string,
  targetActions?: readonly AbilityActionType[] | ((action: AbilityAction) => boolean),
  requiredEnergyScope: RequiredEnergyReductionScope = 'play',
  playCostScope: PlayCostReductionScope = 'play',
): PassiveEffectResult {
  const result: PassiveEffectResult = {
    bpBonus: 0,
    energyReduction: 0,
    playCostReduction: { ap: 0, energy: 0 },
    energyGeneration: 0,
    keywords: [],
    generateEnergyFromFrontLine: false,
    extraDrawCostReduction: 0,
  };

  const selectAction = Array.isArray(targetActions)
    ? ({ type }: AbilityAction) => targetActions.includes(type)
    : typeof targetActions === 'function'
      ? targetActions
      : undefined;
  const selection = {
    route: 'self' as const,
    // Field aura actions are resolved by their owning field query.
    selectAction: (action: AbilityAction) =>
      !isLiveFieldEnergyAction(action) && (!selectAction || selectAction(action)),
  };
  for (const { action, sourceCardId } of liveEffectProviders(
    G,
    card,
    { playerId, turnPlayerId },
    selection,
  )) {
    applyActionToResult(
      G,
      action,
      card,
      sourceCardId,
      playerId,
      result,
      requiredEnergyScope,
      playCostScope,
    );
  }
  return result;
}
