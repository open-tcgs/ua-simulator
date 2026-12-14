import type { CardAbility, GameState, PendingAbility } from '@core-types';
import type { TriggerContext } from '../types';
import { hasSufficientTargetCandidates } from '../logic/confirmAbilityTargets/targetSelectionPreflight';
import { isInteractiveAction } from '../logic/interactiveActions';
import { hasActionField } from './actionLike';
import { conditionsMet } from './conditions';
import { getPlayerField } from './getPlayerField';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import {
  getRequiredTargetCandidates,
  hasOpeningRequiredFieldSelection,
} from './targetSelectionMinimum';

export function reserveTargetingAp(G: GameState, playerId: string, ap: number): GameState {
  if (ap <= 0) return G;
  const field = getPlayerField(G, playerId);
  const fieldKey = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  return { ...G, [fieldKey]: { ...field, apAvailable: field.apAvailable - ap } };
}

/** Only the opening operation can require admission. Later targets may depend on its effects. */
export function hasLegalOpeningTarget(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  context: TriggerContext,
): boolean {
  const { playerId } = context;
  if (
    ability.requireLegalOpeningTarget &&
    !conditionsMet(G, ability, sourceCardId, playerId, context)
  )
    return true;
  const action = ability.requireLegalOpeningTarget
    ? ability.actions.find((step) => conditionsMet(G, step, sourceCardId, playerId, context))
    : hasOpeningRequiredFieldSelection(ability)
      ? ability.actions[0]
      : undefined;
  if (!action || !isInteractiveAction(action) || !hasActionField(action, 'target')) return true;
  if (!['choice', 'opponentChoice', 'opponentDecision'].some((target) => target === action.target))
    return true;
  if (getRequiredTargetCandidates(action, ability) === 0) return true;

  const candidates = getValidTargetsForAction(G, action, playerId, sourceCardId, context).filter(
    (id) => !ability.cost?.sidelineSelf || id !== sourceCardId,
  );
  const pending: PendingAbility = { ability, sourceCardId, playerId, context };
  return hasSufficientTargetCandidates(G, action, pending, candidates);
}
