import { ActiveResolution, EffectAction, GameState } from '@core-types';
import { logger } from '@engine/utils';
import { findCardById, getPlayerField, hasRaidTargets } from '../../effectResolver';
import { hasActionField } from '../../effectResolver/queries/actionLike';
import { DECK_WINDOW_ACTION_TYPES } from './types';

export function handleRaidTransition(
  G: GameState,
  playerId: string,
  currentAction: EffectAction,
  selectedIds?: string[],
) {
  if (
    !hasActionField(currentAction, 'raid') ||
    !currentAction.raid ||
    !selectedIds ||
    selectedIds.length === 0
  ) {
    return;
  }

  const selectedCardId = selectedIds[0];
  const field = getPlayerField(G, playerId);
  const selectedCard = findCardById(G, selectedCardId);

  const raidTargets = selectedCard ? hasRaidTargets(field, selectedCard, { G, playerId }) : [];
  if (selectedCard && raidTargets.length > 0 && G.pendingPlayCard?.cardId === selectedCardId) {
    G.pendingPlayCard.isRaid = true;
  }
}

export function hasDeckWindowForCurrentAction(
  active: ActiveResolution,
  currentAction?: EffectAction,
): boolean {
  if (
    !currentAction ||
    !hasActionField(currentAction, 'lookId') ||
    !DECK_WINDOW_ACTION_TYPES.has(currentAction.type)
  ) {
    return false;
  }

  return !!active.deckWindows?.[currentAction.lookId];
}

export function validateActive(active?: ActiveResolution): boolean {
  if (!active?.ability) {
    logger.error('orderCards: no active resolution or revealed cards or ability');
    return false;
  }

  const actions = active.ability.actions || [];
  if (actions.length === 0) {
    logger.error('orderCards: ability actions array is empty!', active.ability);
    return false;
  }

  const currentAction = actions[active.actionIndex || 0];
  if (hasDeckWindowForCurrentAction(active, currentAction)) {
    return true;
  }

  if (!active.revealedCards) {
    logger.error('orderCards: no active resolution or revealed cards or ability');
    return false;
  }

  return true;
}
