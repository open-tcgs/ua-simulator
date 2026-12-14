import { Ctx } from 'boardgame.io';
import { GameState } from '../../types';
import { getResolverOwnerId } from '../decisionOwnership';

type ResolverOwnerState = Pick<
  GameState,
  'activeResolution' | 'pendingPlayCard' | 'pendingAbilities' | 'triggerBufferPlayerId'
>;

export function getResolverPlayerId(
  G: ResolverOwnerState & Pick<GameState, 'stage'>,
  ctx: Pick<Ctx, 'currentPlayer'>,
): string {
  return getResolverOwnerId(G) ?? ctx.currentPlayer;
}
