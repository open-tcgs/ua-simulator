import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { GameState } from '../../../types/gameState/state';
import { canEnterFieldZone } from './canEnterFieldZone';
import { findCardById } from './findCardById';

/** Whether pending-play handling would wait for input at the current stage. */
export function isPendingPlayPlacementRequired(G: GameState, playerId: string): boolean {
  const pending = G.pendingPlayCard;
  if (!pending || G.pendingGameEnd) return false;

  const card = findCardById(G, pending.cardId);
  // A stale pending-play record cannot be advanced by a mechanical tick.
  if (!card) return true;
  if (resolveCardDefinition(card).type === 'event') return false;

  if (pending.targetZone) return G.stage === 'pickFieldReplacement';
  if (pending.isRaid) return G.stage === 'pickRaidTarget';

  if (pending.autoPlacement) {
    return !canEnterFieldZone(G, card, pending.playerId || playerId, pending.autoPlacement);
  }

  // No targetZone means the player still has to choose a concrete destination.
  return G.stage === 'resolveAbilities';
}
