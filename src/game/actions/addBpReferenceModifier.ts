import type { EffectAction, GameState } from '@core-types';
import { allocateOperationEffectId } from '../effectResolver/operationFieldEffects';

/** Persist an ability's reference adjustment independently of its source card. */
export function addBpReferenceModifierHandler(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
): number {
  if (action.type !== 'addBpReferenceModifier') return 0;
  G.fieldEffects.push({
    type: 'bpReferenceModifier',
    id: allocateOperationEffectId(G, `bp-reference:${sourceCardId}`),
    sourceCardId,
    playerId,
    amount: action.amount,
    optional: action.optional,
    referenceRestrictions: action.referenceRestrictions,
    duration: 'turn',
  });
  return 1;
}
