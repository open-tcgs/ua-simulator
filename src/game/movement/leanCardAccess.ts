import type { CardInstance, CardInstanceId } from '../../types/card/publicTypes';
import type { FieldZone } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';

export interface LeanCardMatch {
  container: CardInstance[];
  index: number;
  playerId: string;
  zone: FieldZone | 'resolution' | 'under';
  parentCardId?: CardInstanceId;
}

type FindCard = (id: CardInstanceId) => LeanCardMatch | null;

// The key is the move-scoped compatibility view. A lookup never outlives its state.
const lookups = new WeakMap<GameState, FindCard>();

export function bindLeanCardAccess(view: GameState, find: FindCard) {
  lookups.set(view, find);
}

export function findLeanCard(state: GameState, id: CardInstanceId) {
  return lookups.get(state)?.(id);
}
