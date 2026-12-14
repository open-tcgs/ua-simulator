import { GameState, ModifyNextBpRangeAction } from '@core-types';
import { allocateOperationEffectId } from '../effectResolver/operationFieldEffects';

function toFieldEffectDuration(duration: ModifyNextBpRangeAction['duration']) {
  return duration === 'permanent' || duration === 'untilStartOfNextTurn' ? duration : 'turn';
}

export const modifyNextBpRangeHandler = (
  G: GameState,
  action: ModifyNextBpRangeAction,
  sourceCardId: string,
  playerId: string,
) => {
  G.fieldEffects.push({
    type: 'bpRangeModifier',
    id: allocateOperationEffectId(G, 'bp-range'),
    amount: action.amount,
    ...(action.targetField && { targetField: action.targetField }),
    sourceCardId,
    playerId,
    duration: toFieldEffectDuration(action.duration),
    useLimit: action.useLimit ?? 1,
  });

  return 1;
};
