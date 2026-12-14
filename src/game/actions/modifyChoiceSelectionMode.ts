import { GameState, ModifyChoiceSelectionModeAction } from '@core-types';
import { allocateOperationEffectId } from '../effectResolver/operationFieldEffects';

export const modifyChoiceSelectionModeHandler = (
  G: GameState,
  action: ModifyChoiceSelectionModeAction,
  sourceCardId: string,
  playerId: string,
): number => {
  G.fieldEffects.push({
    type: 'choiceSelectionModeOverride',
    id: allocateOperationEffectId(G, 'choice-conversion'),
    from: action.from ?? 'chooseOne',
    to: action.to ?? 'chooseAll',
    restrictions: action.restrictions,
    sourceCardId,
    playerId,
    useLimit: action.useLimit,
    optionalOnUse: action.optionalOnUse,
    abilityTiming: action.abilityTiming,
    duration: action.duration && action.duration !== 'attack' ? action.duration : 'turn',
  });

  return 0;
};
