import type { GameState } from '../../../types/gameState/state';
import type { CanonicalAction } from './actionLike';
import { findCardContainer } from './findCardContainer';

const ownerChosenActionTypes = new Set<CanonicalAction['type']>([
  'moveToZone',
  'sideline',
  'switchState',
  'gainKeyword',
]);

/** The affected card's owner chooses the target. The original ability still causes the effect. */
export function isOwnerChosenMove(
  G: GameState,
  action: CanonicalAction | undefined,
  sourcePlayerId: string,
  targetId: string,
): boolean {
  if (!action || !('target' in action) || action.target !== 'opponentDecision') return false;
  if (!ownerChosenActionTypes.has(action.type)) return false;

  const chooserId = G.playerId === sourcePlayerId ? G.playerTwoId : G.playerId;
  return !!chooserId && findCardContainer(G, targetId)?.playerId === chooserId;
}
