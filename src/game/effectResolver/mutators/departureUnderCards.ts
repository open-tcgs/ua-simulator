import type { CardAbility } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';

/** A departing source must retain its attachments until its own detach effect runs. */
export function usesDepartureUnderCards(ability: CardAbility): boolean {
  return (
    ability.timing === 'onSidelined' &&
    ability.actions.some(
      (action) =>
        action.type === 'moveToZone' &&
        action.sourceZone === 'under' &&
        action.target !== 'lastChosen' &&
        !action.restrictions?.zones?.some((zone) => zone !== 'under'),
    )
  );
}

export function hasQueuedDepartureUnderCards(
  G: GameState,
  cardId: string,
  finishingCurrent = false,
): boolean {
  const pending = finishingCurrent ? G.pendingAbilities.slice(1) : G.pendingAbilities;
  return [...pending, ...G.triggerBuffer].some(
    (entry) =>
      entry.sourceCardId === cardId &&
      entry.context?.triggeringCardId === cardId &&
      usesDepartureUnderCards(entry.ability),
  );
}
