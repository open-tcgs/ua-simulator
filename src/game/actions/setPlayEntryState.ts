import type { GameState } from '@core-types';
import type { SetPlayEntryStateAction } from '../../types/actions/setPlayEntryState';

export function setPlayEntryStateHandler(
  G: GameState,
  action: SetPlayEntryStateAction,
  sourceCardId: string,
  playerId: string,
): number {
  const { affinity, state, uses, duration } = action;
  G.fieldEffects.push({
    type: 'playEntryState',
    sourceCardId,
    playerId,
    affinity,
    state,
    uses,
    duration,
  });
  return 1;
}
