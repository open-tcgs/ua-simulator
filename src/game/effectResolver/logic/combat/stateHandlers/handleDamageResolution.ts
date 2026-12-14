import { GameState } from '@core-types';
import { ResolverContext } from '../../../types';
import { getPlayOrder } from '../utils';
import { resolveSkipBlock } from '../resolveSkipBlock';

export function handleDamageResolution(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): void {
  const { attackerId } = G.combatState;
  const playOrder = getPlayOrder(G.combatState);
  resolveSkipBlock(G, attackerId!, playOrder, ctx);
  G.combatState.phase = 'RESOLVING_LIFE_TRIGGERS';
}
