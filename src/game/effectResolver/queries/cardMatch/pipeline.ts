import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { checkAffinityRestrictions, checkKeywordRestrictions } from './evaluators/affinityKeyword';
import {
  checkAnyOf,
  checkSourceRestrictions,
  matchesRaidEventRestrictions,
} from './evaluators/composite';
import {
  checkDynamicReferenceRestrictions,
  checkUniquePropertyRestrictions,
} from './evaluators/dynamicReferences';
import { checkCostRestrictions, checkFulfillsRequiredEnergy } from './evaluators/energyCost';
import {
  checkCardsUnderCount,
  checkFieldRestrictions,
  checkNotNamedOnField,
  checkSameLineRestriction,
  checkVisibilityRestriction,
} from './evaluators/fieldPlacement';
import {
  checkChosenByAbilityThisTurn,
  checkCombatRestrictions,
  checkHistoryRestrictions,
} from './evaluators/historyCombat';
import {
  checkCardIdRestriction,
  checkCardNumberRestriction,
  checkIdentityRestrictions,
} from './evaluators/identity';
import { checkActionRestriction } from './evaluators/actionRestriction';
import { checkPowerRestrictions } from './evaluators/power';
import {
  checkCanRaid,
  checkRaidAndResting,
  checkReturnBaseToHand,
} from './evaluators/raidMechanics';
import { checkTriggerRestrictions } from './evaluators/triggerAbilities';
import { CardMatchContext } from './types';
import { isExcludedSavedResultCard } from '../../../actions/saveActionResult';
import { getActiveConditionalAliasNames, getEffectiveCardName } from '../getEffectiveCardName';

/** Adds live conditional aliases unless the names come from a recorded snapshot. */
function withConditionalAliasNames(
  card: CardInstance,
  context: CardMatchContext,
): CardMatchContext {
  if (context.recordedNames || context.additionalNames || !context.G) return context;
  const guarded = !!card.gameCardId && !!context.effectiveNameGuard?.has(card.gameCardId);
  return {
    ...context,
    additionalNames: guarded
      ? []
      : getActiveConditionalAliasNames(context.G, card, context.cardOwnerId),
  };
}

export function checkCardMatch(
  card: CardInstance,
  restrictions: CardRestrictions | undefined,
  context: CardMatchContext = {},
): boolean {
  if (!restrictions) return true;

  const resolvedContext =
    context.effectiveName || !context.G
      ? context
      : {
          ...context,
          effectiveName: getEffectiveCardName(
            context.G,
            card,
            context.cardOwnerId,
            context.effectiveNameGuard,
          ),
          effectiveNameGuard: context.effectiveNameGuard,
        };

  const namedContext = withConditionalAliasNames(card, resolvedContext);

  if (isExcludedSavedResultCard(context.G, restrictions.excludeSavedResultKey, card.gameCardId)) {
    return false;
  }

  return matchesAllCardRestrictions(card, restrictions, namedContext);
}

function matchesAllCardRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: CardMatchContext,
): boolean {
  return (
    checkSourceRestrictions(
      card,
      restrictions,
      context.sourceCardId,
      context.G,
      context.playerId,
    ) &&
    checkBasicRestrictions(card, restrictions, context) &&
    checkPowerRestrictions(card, restrictions, context) &&
    checkAffinityRestrictions(card, restrictions) &&
    checkModernRestrictions(card, restrictions, context) &&
    checkFieldRestrictions(card, restrictions, context.G, context.playerId)
  );
}

function checkBasicRestrictions(
  card: CardInstance,
  r: CardRestrictions,
  context: CardMatchContext,
): boolean {
  if (!checkIdentityRestrictions(card, r, context)) return false;
  if (!checkVisibilityRestriction(card, r)) return false;
  if (!checkCostRestrictions(card, r, context)) return false;
  if (!checkRaidAndResting(card, r)) return false;
  if (!checkCardIdRestriction(card, r)) return false;
  if (!checkCardNumberRestriction(card, r)) return false;
  return true;
}

function checkModernRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: {
    G?: GameState;
    chosenTargets?: string[];
    sourceCardId?: string;
    playerId?: string;
    raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
  },
): boolean {
  const checks = [
    () => matchesRaidEventRestrictions(card, restrictions, context.G),
    () => checkUniquePropertyRestrictions(card, restrictions, context.G, context.chosenTargets),
    () => checkTriggerRestrictions(card, restrictions, context.G),
    () => checkAnyOf(card, restrictions, context),
    () => checkHistoryRestrictions(card, restrictions, context),
    () => checkCombatRestrictions(card, restrictions, context.G),
    () => checkActionRestriction(card, restrictions, context.G),
    () => checkKeywordRestrictions(card, restrictions, context),
    () => checkSameLineRestriction(card, restrictions, context),
    () => checkDynamicReferenceRestrictions(card, restrictions, context),
    () => checkChosenByAbilityThisTurn(card, restrictions, context),
    () => checkReturnBaseToHand(card, restrictions, context),
    () => checkCardsUnderCount(card, restrictions),
    () => checkFulfillsRequiredEnergy(card, restrictions, context),
    () => checkCanRaid(card, restrictions, context),
    () => checkNotNamedOnField(card, restrictions, context),
  ];

  return checks.every((check) => check());
}
