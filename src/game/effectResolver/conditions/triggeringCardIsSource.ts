import { CardCondition } from '@core-types';
import { ConditionHandler } from './types';

type TriggeringCardIsSourceCondition = Extract<CardCondition, { type: 'triggeringCardIsSource' }>;

export const triggeringCardIsSourceHandler: ConditionHandler<TriggeringCardIsSourceCondition> = (
  _G,
  _condition,
  sourceCardId,
  _playerId,
  context,
) => {
  return !!context?.triggeringCardId && context.triggeringCardId === sourceCardId;
};
