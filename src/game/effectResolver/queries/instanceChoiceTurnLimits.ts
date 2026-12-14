import type { CardAbility } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { isNamedAbilityUsed } from './isNamedAbilityUsed';

export function getInstanceChoiceScope(sourceCardId: string, abilityId: string): string {
  return `choice:${JSON.stringify([sourceCardId, abilityId])}`;
}

export function getScopedChoiceKey(scope: string, choiceId: string): string {
  return `${scope}:${JSON.stringify(choiceId)}`;
}

/** Reject a mandatory menu if every choice has reached its turn limit. */
export function hasExhaustedActivationMenu(
  G: GameState,
  ability: CardAbility,
  sourceCardId: string,
  playerId: string,
): boolean {
  const { choices } = ability;
  if (
    ability.timing !== 'activateMain' ||
    canDeclineMenu(ability) ||
    hasIndependentActions(ability) ||
    ability.chooseAllIf ||
    ability.noValidChoiceContinuation ||
    !choices?.length
  ) {
    return false;
  }

  const scope = getInstanceChoiceScope(sourceCardId, ability.id);
  return choices.every(
    (choice) =>
      choice.namedOPTsToMark?.some((key) => isNamedAbilityUsed(G, playerId, key)) ||
      (choice.oncePerTurn === true &&
        isNamedAbilityUsed(G, playerId, getScopedChoiceKey(scope, choice.id))),
  );
}

function canDeclineMenu(ability: CardAbility): boolean {
  return !!(
    ability.optional ||
    ability.confirmOptionalBeforeActions ||
    ability.optionalFallback ||
    ability.minChoices === 0
  );
}

function hasIndependentActions(ability: CardAbility): boolean {
  // A target picker used solely to set up the menu cannot resolve on its own.
  return (
    ability.actions.length > 0 &&
    !(
      ability.resolveActionsBeforeChoice &&
      ability.actions.every((action) => action.type === 'chooseTarget')
    )
  );
}
