import { CardAbility, EffectAction, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { checkAbilityPreamble } from '../logic/checkAbilityPreamble';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { isCardInValidZoneForAbility } from './isCardInValidZoneForAbility';
import { hasActionField } from './actionLike';
import { findCardById } from './findCardById';
import { isAbilitySuppressed } from './isAbilitySuppressed';
import { isSinglePartnerSwap } from './swap';
import { quoteActivationWaiver } from './activationWaiver';
import { hasLegalOpeningTarget, reserveTargetingAp } from './openingTargetAdmission';
import { getValidChoices } from './getValidChoices';
import { hasExhaustedActivationMenu } from './instanceChoiceTurnLimits';

/**
 * Validates if an ability can be activated without mutating state (dryRun = true).
 * Checks for OPT, conditions, and ability costs.
 */
function resolveActivationTurnPlayerId(
  G: GameState,
  playerId: string,
  context?: TriggerContext,
): string {
  return (
    context?.turnPlayerId ??
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    playerId
  );
}

export function canActivateAbility(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  const sourceCard = findCardById(G, sourceCardId);
  if (sourceCard && isAbilitySuppressed(sourceCard, ability, G)) {
    return false;
  }
  if (!isCardInValidZoneForAbility(G, ability, sourceCardId, context)) {
    return false;
  }
  if (hasExhaustedActivationMenu(G, ability, sourceCardId, playerId)) {
    return false;
  }
  const effectiveContext: TriggerContext = {
    playerId,
    turnPlayerId: resolveActivationTurnPlayerId(G, playerId, context),
    ...context,
  };
  if (!hasLegalMandatoryActivationTargets(G, ability, sourceCardId, effectiveContext)) {
    return false;
  }
  return checkAbilityPreamble(G, ability, sourceCardId, playerId, true, effectiveContext) === true;
}

// A mandatory menu may commit a shared turn limit before its source picker opens.
function requiresMovementPreflight(ability: CardAbility): boolean {
  return (
    !ability.actions.length &&
    !ability.optional &&
    !ability.optionalFallback &&
    !ability.noValidChoiceContinuation &&
    !ability.chooseAllIf &&
    ability.minChoices !== 0 &&
    ability.choices?.some(
      (choice) => choice.requireLegalFirstTarget && choice.actions[1]?.type === 'lineMove',
    ) === true
  );
}

function hasLegalMandatoryActivationTargets(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  context: TriggerContext,
): boolean {
  if (ability.timing !== 'activateMain') return true;
  const { playerId } = context;
  const source = findCardById(G, sourceCardId);
  const waived = source && quoteActivationWaiver(G, source, ability, playerId);
  const targetingState = waived ? G : reserveTargetingAp(G, playerId, ability.cost?.ap ?? 0);
  if (
    requiresMovementPreflight(ability) &&
    !getValidChoices(targetingState, { ability, sourceCardId, playerId, context }, playerId).length
  )
    return false;
  if (!hasLegalOpeningTarget(targetingState, ability, sourceCardId, context)) return false;
  if (ability.requireLegalOpeningTarget) return true;
  return !ability.actions.some(
    (action) =>
      isMandatoryChoiceAction(action) &&
      getValidTargetsForAction(G, action, playerId, sourceCardId, context).length === 0,
  );
}

const CHOICE_TARGETS = new Set(['choice', 'opponentChoice', 'opponentDecision']);

function isChoiceTarget(target: unknown): boolean {
  return typeof target === 'string' && CHOICE_TARGETS.has(target);
}

function hasChoiceTarget(action: EffectAction): boolean {
  return hasActionField(action, 'target') && isChoiceTarget(action.target);
}

function isExplicitlyNonInteractive(action: EffectAction): boolean {
  return hasActionField(action, 'isInteractive') && action.isInteractive === false;
}

function hasZeroSelection(action: EffectAction): boolean {
  const min = hasActionField(action, 'minSelection') ? action.minSelection : undefined;
  const max = hasActionField(action, 'maxSelection') ? action.maxSelection : undefined;
  return min === 0 || max === 0;
}

function hasZeroRestrictionSelection(action: EffectAction): boolean {
  if (!hasActionField(action, 'restrictions') || !action.restrictions) return false;
  const { minSelection, maxSelection } = action.restrictions;
  return minSelection === 0 || maxSelection === 0;
}

function isMandatoryChoiceAction(action: EffectAction): boolean {
  const isSelfLineMove = action.type === 'lineMove' && action.target === 'self';
  const requiresChoice =
    action.type === 'gainAbility'
      ? isChoiceTarget(action.deriveFromSource?.target)
      : isSelfLineMove || (isDirectTargetEffectAction(action) && hasChoiceTarget(action));
  return (
    requiresChoice &&
    !isExplicitlyNonInteractive(action) &&
    !hasZeroSelection(action) &&
    !hasZeroRestrictionSelection(action)
  );
}

function isDirectTargetEffectAction(action: EffectAction): boolean {
  if (isSinglePartnerSwap(action)) return true;
  return [
    'modifyBP',
    'gainKeyword',
    'gainEnergyGeneration',
    'switchState',
    'removeKeyword',
    'suppressAbilities',
    'preventMovement',
    'preventAttacking',
    'preventBlocking',
    'modifySnipeTargetRestrictions',
  ].includes(action.type);
}
