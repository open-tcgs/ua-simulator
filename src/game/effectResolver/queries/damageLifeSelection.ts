import type { DealDamageAction } from '../../../types/actions/dealDamage';
import type { GameState } from '../../../types/gameState/state';
import { getPlayerField } from './getPlayerField';
import { getOpponentField } from './getOpponentField';

export function getDamageLifeCards(G: GameState, action: DealDamageAction, playerId: string) {
  return (action.target === 'self' ? getPlayerField(G, playerId) : getOpponentField(G, playerId))
    .life;
}

export function getDamageLifeSelectionCount(
  G: GameState,
  action: DealDamageAction,
  playerId: string,
) {
  const packet = G.activeResolution?.pendingDamagePacket;
  const count =
    packet?.kind === 'direct' && packet.status === 'ready'
      ? packet.currentCount
      : (action.count ?? 1);
  return Math.min(count, getDamageLifeCards(G, action, playerId).length);
}

export function isDamageLifeSelectionValid(
  G: GameState,
  action: DealDamageAction,
  playerId: string,
  targets: string[],
): boolean {
  const candidates = getDamageLifeCards(G, action, playerId);
  return (
    targets.length === getDamageLifeSelectionCount(G, action, playerId) &&
    new Set(targets).size === targets.length &&
    targets.every((id) => candidates.some((card) => card.gameCardId === id))
  );
}
