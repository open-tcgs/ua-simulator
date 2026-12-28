import type { EffectAction, GameState, PendingAbility } from '@core-types';
import { hasActionField, withActionFields } from '../../queries/actionLike';
import { findCardById } from '../../queries/findCardById';
import { getValidTargetsForAction } from '../../queries/getValidTargetsForAction';
import { canReachSelectionStatSum } from '../../queries/hasRequiredSelectionStatSum';
import { matchesSelectionRelation } from '../../queries/selectionRelation';
import { getLegalSwapPair } from '../../queries/swap';
import { getHandToSidelineEnergyProfiles } from '../../queries/handToSidelineEnergy';
import { canMeetFieldSelectionMinimum } from '../../queries/fieldSelectionStatSum';
import { getRequiredTargetCandidates } from '../../queries/targetSelectionMinimum';
import {
  getUnderMoveSelectionBounds,
  isUnderMoveChoice,
} from '../../queries/resolveUnderMoveTargets';

export function hasSufficientTargetCandidates(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  validTargets: string[],
): boolean {
  const minimum = getFeasibleSelectionMinimum(G, action, pending, validTargets.length);
  if (minimum === undefined) return false;

  if (
    (action.type === 'switchState' || action.type === 'moveToZone') &&
    !canReachSelectionStatSum(G, action, validTargets, pending.playerId)
  ) {
    return false;
  }

  return (
    canMeetFieldSelectionMinimum(G, action, validTargets, minimum, pending) &&
    canFillTargetGroups(G, action, pending) &&
    canReachRequiredEnergy(G, action, validTargets, pending.playerId) &&
    canMatchSharedAttribute(G, action, pending, validTargets, minimum) &&
    canMatchGroupedSwapRelation(G, action, pending)
  );
}

function getFeasibleSelectionMinimum(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  count: number,
): number | undefined {
  if (isUnderMoveChoice(action)) {
    return getUnderMoveSelectionBounds(G, action, pending, count)?.minSelection;
  }
  const minimum = getRequiredTargetCandidates(action, pending.ability);
  return count >= Math.max(1, minimum) ? minimum : undefined;
}

function canFillTargetGroups(G: GameState, action: EffectAction, pending: PendingAbility): boolean {
  if (!hasActionField(action, 'targetGroups') || !action.targetGroups?.length) return true;

  return action.targetGroups.every((group) => {
    const minimum = 'maxCount' in group ? (group.minCount ?? 0) : (group.count ?? 0);
    if (minimum === 0) return true;
    const groupAction = withActionFields(action, {
      targetGroups: undefined,
      restrictions: group.restrictions,
    });
    return (
      getValidTargetsForAction(
        G,
        groupAction,
        pending.playerId,
        pending.sourceCardId,
        pending.context,
      ).length >= minimum
    );
  });
}

function canReachRequiredEnergy(
  G: GameState,
  action: EffectAction,
  validTargets: string[],
  playerId: string,
): boolean {
  if (action.type !== 'moveToZone') return true;
  const minimum = action.restrictions?.selectionRequiredEnergyMin;
  if (minimum === undefined) return true;
  const total = validTargets.reduce((sum, id) => {
    const card = findCardById(G, id);
    if (!card) return sum;
    const profiles =
      action.destinationZone === 'sidelined'
        ? getHandToSidelineEnergyProfiles(G, card, playerId)
        : [];
    return (
      sum + Math.max(card.requiredEnergy, ...profiles.map((profile) => profile.requiredEnergy))
    );
  }, 0);
  return total >= minimum;
}

function canMatchSharedAttribute(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
  validTargets: string[],
  minimum: number,
): boolean {
  if (
    hasActionField(action, 'selectionRelation') &&
    typeof action.selectionRelation === 'object' &&
    action.selectionRelation?.type === 'sharedAttribute' &&
    minimum > 1
  ) {
    const relation = action.selectionRelation;
    return validTargets.some(
      (first) =>
        validTargets.filter(
          (id) =>
            id === first ||
            matchesSelectionRelation(G, relation, [first, id], pending.context?.turnPlayerId),
        ).length >= minimum,
    );
  }

  return true;
}

/**
 * A grouped `swap` with a selection relation needs one legal pair whose picks
 * come from different groups and satisfy the relation. Without such a pair the
 * selection cannot complete, so the action is skipped instead of prompting.
 */
function canMatchGroupedSwapRelation(
  G: GameState,
  action: EffectAction,
  pending: PendingAbility,
): boolean {
  if (action.type !== 'swap' || !action.selectionRelation) return true;
  const groups = action.targetGroups ?? [];
  if (groups.length < 2) return true;

  const groupCandidates = groups.map((group) => {
    const groupAction = withActionFields(action, {
      targetGroups: undefined,
      selectionRelation: undefined,
      chosenTargets: undefined,
      restrictions: group.restrictions,
    });
    return getValidTargetsForAction(
      G,
      groupAction,
      pending.playerId,
      pending.sourceCardId,
      pending.context,
    );
  });

  return groupCandidates.some((firstGroup, firstIndex) =>
    groupCandidates.some(
      (laterGroup, laterIndex) =>
        laterIndex > firstIndex &&
        firstGroup.some((firstId) =>
          laterGroup.some(
            (laterId) =>
              laterId !== firstId &&
              !!getLegalSwapPair(G, firstId, laterId, pending.playerId, pending.sourceCardId) &&
              matchesSelectionRelation(
                G,
                action.selectionRelation,
                [firstId, laterId],
                pending.context?.turnPlayerId,
              ),
          ),
        ),
    ),
  );
}
