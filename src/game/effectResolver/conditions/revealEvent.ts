import type { ConditionBranch, ConditionHandler } from './types';

export const revealEventHandler: ConditionHandler<ConditionBranch<'revealEvent'>> = (
  _G,
  condition,
  _sourceCardId,
  playerId,
  context,
) => {
  if (!context?.revealCause) return false;
  if (condition.from && context.previousZone !== condition.from) return false;
  if (!condition.sourceOwner || condition.sourceOwner === 'any') return true;
  const controller = context.revealCause.sourcePlayerId;
  if (controller === undefined) return false;
  return condition.sourceOwner === 'self' ? controller === playerId : controller !== playerId;
};
