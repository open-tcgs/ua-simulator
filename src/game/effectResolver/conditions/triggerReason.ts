import { TriggerContext } from '../types';
import { ConditionBranch, ConditionHandler } from './types';

function isAbilityTriggerReason(context: TriggerContext): boolean {
  if (context.reason === 'ability') return true;
  if (context.reason !== 'cost') return false;
  const cause = context.zoneChangeCause;
  if (!cause) return false;
  return cause.kind === 'paidCost' || Boolean(cause.sourceAbilityId || cause.sourceCardId);
}

export const triggerReasonHandler: ConditionHandler<ConditionBranch<'triggerReason'>> = (
  _G,
  condition,
  _sourceCardId,
  _playerId,
  context,
) => {
  if (!context) return false;

  const { value } = condition;

  if (value === 'fromHand') {
    return context.previousZone === 'hand';
  }

  if (!context.reason) return false;
  if (value === 'any') return true;
  if (value === 'ability') return isAbilityTriggerReason(context);

  return context.reason === value;
};
