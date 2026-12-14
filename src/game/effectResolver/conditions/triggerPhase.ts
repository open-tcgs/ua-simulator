import type { ConditionBranch, ConditionHandler } from './types';

export const triggerPhaseHandler: ConditionHandler<ConditionBranch<'triggerPhase'>> = (
  _G,
  condition,
  _sourceCardId,
  _playerId,
  context,
) => context?.phase !== undefined && context.phase === condition.value;
