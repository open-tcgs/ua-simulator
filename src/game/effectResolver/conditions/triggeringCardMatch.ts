import { CardCondition } from '@core-types';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionHandler } from './types';

type TriggeringCardMatchCondition = Extract<CardCondition, { type: 'triggeringCardMatch' }>;

export const triggeringCardMatchHandler: ConditionHandler<TriggeringCardMatchCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  if (!context?.triggeringCardId) return false;
  if (condition.attackingPlayer === 'self') {
    if (context.attackerCardId !== context.triggeringCardId || context.playerId !== playerId) {
      return false;
    }
    // A side-only observer still matches when Life effects removed the attacker.
    if (!condition.restrictions) return true;
  }
  const triggeringCard = findCardById(G, context.triggeringCardId);
  if (!triggeringCard) return false;

  return matchesRestrictions(triggeringCard, condition.restrictions, {
    G,
    sourceCardId,
    playerId,
    skipProtectionCheck: true,
  });
};
