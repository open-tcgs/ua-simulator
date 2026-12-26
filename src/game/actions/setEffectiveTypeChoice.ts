import type { GameState } from '@core-types';
import type { SetEffectiveTypeChoiceAction } from '../../types/actions/effectiveTypeChoice';

// Store consent, never a duplicate grant. The live provider still owns all
// zone, suppression, turn and evaluating-source checks.
export function setEffectiveTypeChoiceHandler(
  G: GameState,
  action: SetEffectiveTypeChoiceAction,
  sourceCardId: string,
  playerId: string,
): number {
  const { choiceKey, use, enabled } = action;
  const index = G.fieldEffects.findIndex(
    (effect) =>
      effect.type === 'effectiveTypeChoice' &&
      effect.playerId === playerId &&
      effect.sourceCardId === sourceCardId &&
      effect.choiceKey === choiceKey &&
      effect.use === use,
  );
  if (enabled === (index !== -1)) return 0;
  if (enabled) {
    G.fieldEffects.push({
      type: 'effectiveTypeChoice',
      choiceKey,
      use,
      sourceCardId,
      playerId,
      duration: 'turn',
    });
  } else {
    G.fieldEffects.splice(index, 1);
  }
  return 1;
}
