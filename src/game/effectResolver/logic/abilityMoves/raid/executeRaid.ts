import type { GameState } from '@core-types';

export { executeRaid, getPreRaidBasePower } from '../../../../movement/stacks';

export function cancelRaid(G: GameState) {
  G.pendingRaidCardId = '';
}
