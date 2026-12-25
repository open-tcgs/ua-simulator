import type { ActiveResolution, EffectAction, GameState } from '@core-types';
import type { ActionByType } from '../queries/actionLike';
import {
  getDeckSelectionPropertyValues,
  getDeckSelectionRule,
  selectableFromVisible,
} from '../../queries/deckSelection';
import { getMoveLookedCardsCandidateIds } from './moveLookedCardsCandidates';
import { getDeckWindowOwnerId } from './ownership';

type SelectableDeckWindowAction = ActionByType<'moveLookedCards'> | ActionByType<'playLookedCards'>;

function isSelectableDeckWindowAction(
  action: EffectAction | undefined,
): action is SelectableDeckWindowAction {
  return action?.type === 'moveLookedCards' || action?.type === 'playLookedCards';
}

/** Base candidates for a looked-card selection; the same source the confirm step validates against. */
export function getDeckSelectionCandidateIds(
  G: GameState,
  active: ActiveResolution,
  action: SelectableDeckWindowAction,
  playerId: string,
): string[] {
  const deckWindow = action.lookId ? active.deckWindows?.[action.lookId] : undefined;
  if (!deckWindow) return [];
  if (active.validTargets) return [...active.validTargets];
  return action.type === 'moveLookedCards'
    ? getMoveLookedCardsCandidateIds(G, active, action, active.playerId ?? playerId)
    : deckWindow.cards.map((card) => card.gameCardId);
}

/**
 * Engine query: looked cards that may be added to `selectedIds` for the active
 * moveLookedCards/playLookedCards action. Pure; delegates to the shared query.
 */
export function getSelectableTargets(
  G: GameState,
  active: ActiveResolution,
  selectedIds: readonly string[],
  playerId: string,
  action: EffectAction | undefined = active.ability?.actions?.[active.actionIndex ?? 0],
): string[] {
  if (!isSelectableDeckWindowAction(action) || !action.lookId) return [];
  const deckWindow = active.deckWindows?.[action.lookId];
  if (!deckWindow) return [];
  const candidates = getDeckSelectionCandidateIds(G, active, action, playerId);
  const rule = getDeckSelectionRule(action, candidates.length);
  const ownerId = getDeckWindowOwnerId(deckWindow, playerId);
  return selectableFromVisible(
    candidates,
    selectedIds,
    rule,
    getDeckSelectionPropertyValues(deckWindow.cards, rule, G, ownerId, active.sourceCardId),
  );
}
