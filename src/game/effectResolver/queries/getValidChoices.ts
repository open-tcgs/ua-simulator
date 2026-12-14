import type { CardChoice, CardInstance, GameState, PendingAbility } from '@core-types';
import { logger as debugLogger } from '@engine/utils';
import { payCost } from '../mutators/payCost';
import { hasSufficientTargetCandidates } from '../logic/confirmAbilityTargets/targetSelectionPreflight';
import { canEnterFieldZone } from './canEnterFieldZone';
import { checkPlayRestrictions } from './checkPlayRestrictions';
import { conditionsMet } from './conditions';
import { isNamedAbilityUsed } from './isNamedAbilityUsed';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { filterSavedLineMoveChoices } from './lineMove';

function hasOpeningTargets(
  G: GameState,
  choice: CardChoice,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  const { sourceCardId } = pending;
  const firstAction = choice.actions[0];
  if (!firstAction) return false;
  const candidates = getValidTargetsForAction(
    G,
    firstAction,
    activePlayerId,
    sourceCardId,
    pending.context,
  );
  // Before a branch is selected its follow-up isn't in activeResolution yet.
  const valid = filterSavedLineMoveChoices(
    G,
    firstAction,
    activePlayerId,
    sourceCardId,
    candidates,
    choice.actions[1],
  );
  return hasSufficientTargetCandidates(G, firstAction, pending, valid);
}

/**
 * Filters the available choices based on their conditions.
 */
export function getValidChoices(G: GameState, pending: PendingAbility, activePlayerId: string) {
  const { ability, sourceCardId } = pending;
  if (!ability?.choices) return [];

  const conditionContext = {
    ...pending.context,
    playerId: pending.context?.playerId ?? activePlayerId,
    raidAdmission: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') =>
      checkPlayRestrictions(G, raidCard, activePlayerId, targetZone, { playAsRaid: true }) &&
      canEnterFieldZone(G, raidCard, activePlayerId, targetZone),
  };

  return ability.choices.filter((choice) => {
    if (choice.namedOPTsToMark?.some((opt) => isNamedAbilityUsed(G, activePlayerId, opt))) {
      return false;
    }

    const conditionsSatisfied = conditionsMet(
      G,
      choice,
      sourceCardId,
      activePlayerId,
      conditionContext,
    );
    if (!conditionsSatisfied) return false;

    if (choice.requireLegalFirstTarget && !hasOpeningTargets(G, choice, pending, activePlayerId))
      return false;

    // Check costs without spending them.
    if (choice.cost) {
      const canAfford = payCost(G, choice.cost, sourceCardId, activePlayerId, undefined, true);
      if (!canAfford) {
        debugLogger.debug(
          `[CHOICE] Filtered choice '${choice.description}' due to insufficient cost affordance`,
        );
        return false;
      }
    }

    return true;
  });
}
