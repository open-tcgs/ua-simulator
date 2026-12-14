import { GameState, GrantCostReplacementAction } from '@core-types';
import { allocateOperationEffectId } from '../effectResolver/operationFieldEffects';
import { resolveTargetIds } from '../effectResolver/queries';

export const grantCostReplacementHandler = (
  G: GameState,
  action: GrantCostReplacementAction,
  sourceCardId: string,
  playerId: string,
): number => {
  if (action.nextMatchingActivation) {
    G.fieldEffects.push({
      type: 'costReplacement',
      id: allocateOperationEffectId(G, 'activation-waiver'),
      timing: action.timing,
      replace: action.replace,
      with: action.with,
      optional: false,
      restrictions: action.restrictions,
      sourceCardId,
      playerId,
      duration: 'turn',
    });
    return 1;
  }
  const targetIds = resolveTargetIds(G, action, sourceCardId, playerId);
  for (const targetId of targetIds) {
    G.fieldEffects.push({
      type: 'costReplacement',
      targetCardId: targetId,
      timing: action.timing,
      replace: action.replace,
      with: action.with,
      optional: action.optional,
      restrictions: action.restrictions,
      sourceCardId,
      playerId,
      duration: 'turn',
    });
  }
  return targetIds.length;
};
