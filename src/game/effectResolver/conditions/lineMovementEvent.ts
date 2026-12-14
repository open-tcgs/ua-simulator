import { CardCondition } from '@core-types';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionHandler } from './types';

type LineMovementEventCondition = Extract<CardCondition, { type: 'lineMovementEvent' }>;

function targetFieldMatches(
  movedCardOwnerId: string,
  abilityOwnerId: string,
  targetField: LineMovementEventCondition['targetField'],
): boolean {
  const scope = targetField ?? 'self';
  if (scope === 'any') return true;
  if (scope === 'self') return movedCardOwnerId === abilityOwnerId;
  return movedCardOwnerId !== abilityOwnerId;
}

function eventShapeMatches(
  condition: LineMovementEventCondition,
  context: NonNullable<Parameters<ConditionHandler>[4]>,
): boolean {
  if (!context.triggeringCardId) return false;
  if (!context.previousZone || !context.destinationZone) return false;
  if (condition.from && context.previousZone !== condition.from) return false;
  if (condition.to && context.destinationZone !== condition.to) return false;
  return !(condition.phase && context.phase !== condition.phase);
}

export const lineMovementEventHandler: ConditionHandler<LineMovementEventCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  if (!context || !context.triggeringCardId || !eventShapeMatches(condition, context)) return false;
  if (!targetFieldMatches(context.playerId, playerId, condition.targetField)) return false;

  const movedCard = findCardById(G, context.triggeringCardId);
  if (!movedCard) return false;

  return matchesRestrictions(movedCard, condition.restrictions, {
    G,
    sourceCardId,
    playerId,
    skipProtectionCheck: true,
  });
};
