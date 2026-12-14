import type { GameState } from '../../types/gameState/state';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';

export function getTargetOwnerCombatRestrictions(G: GameState, ids: string[] = []) {
  return ids.flatMap((id) => {
    const target = findCardContainer(G, id);
    if (!target || (target.zone !== 'frontLine' && target.zone !== 'energyLine')) return [];
    return [{ targetCardIds: [id], targetOwner: target.playerId }];
  });
}
