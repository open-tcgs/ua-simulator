import { setTurnPhase } from '../turnPhase';
import { GameState } from '../../types';

/**
 * Locks turn history by preventing further movement and AP draw.
 */
export function lockTurnHistory(G: GameState) {
  if (G.turnPhase === undefined || G.turnPhase === 'draw' || G.turnPhase === 'movement') {
    setTurnPhase(G, 'main');
  }
}
