import { ActiveResolution, GameState } from '@core-types';
import { ActionByType } from '../queries/actionLike';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { getMatchingDeckSelectionSlots } from '../../queries/deckSelection';
import { isMovementRestricted } from '../queries/isMovementRestricted';

export function getMoveLookedCardsCandidateIds(
  G: GameState,
  active: ActiveResolution,
  action: ActionByType<'moveLookedCards'>,
  playerId: string,
): string[] {
  const deckWindow = action.lookId ? active.deckWindows?.[action.lookId] : undefined;
  if (!deckWindow) return [];

  return deckWindow.cards
    .filter(
      (card) =>
        !(
          action.destination === 'sidelined' &&
          deckWindow.sourceZone === 'life' &&
          isMovementRestricted(
            G,
            card,
            playerId,
            'sidelined',
            { category: 'ability', sourcePlayerId: active.playerId ?? playerId },
            deckWindow.sourceZone,
          )
        ) &&
        matchesRestrictions(card, action.restrictions, {
          G,
          playerId,
          sourceCardId: active.sourceCardId,
          skipProtectionCheck: true,
        }) &&
        (!action.selectionSlots ||
          getMatchingDeckSelectionSlots(
            card,
            action.selectionSlots,
            G,
            playerId,
            active.sourceCardId,
          ).length > 0),
    )
    .map((card) => card.gameCardId);
}
