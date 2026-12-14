import type { GameState } from '@core-types';
import type { PreventApReadyByAbilitiesAction } from '../../types/actions/preventApReadyByAbilities';

export function preventApReadyByAbilitiesHandler(
  G: GameState,
  _action: PreventApReadyByAbilitiesAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
): number {
  G.fieldEffects.push({
    type: 'abilityApReadyRestriction',
    playerId,
    sourceCardId,
    duration: 'untilTurnChanges',
  });
  return lastCount;
}
