import { GameState } from '@core-types';
import { ConditionHandler } from './types';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { TriggerContext } from '../types';

/**
 * Handler for 'causeRestriction' condition.
 * Checks if the card that caused the trigger (causeCardId) matches the provided restrictions.
 */
export const causeRestrictionHandler: ConditionHandler = (
  G: GameState,
  condition,
  sourceCardId: string,
  _playerId: string,
  context?: TriggerContext,
): boolean => {
  if (condition.type !== 'causeRestriction') return false;
  if (!context?.causeCardId) return false;

  const causeCard = findCardById(G, context.causeCardId);
  if (!causeCard) return false;

  return matchesRestrictions(causeCard, condition.causeRestriction, {
    G,
    playerId: _playerId,
    sourceCardId,
    skipProtectionCheck: true,
  });
};
