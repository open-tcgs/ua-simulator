import { GameState, PendingAbility } from '@core-types';
/**
 * Adds an ability to the pending queue with proper prioritization.
 * If an ability is currently resolving, new abilities are inserted after it
 * but before other pre-existing abilities in the queue.
 */
export function queueAbilityInstance(G: GameState, instance: PendingAbility) {
  if (G.activeResolution) {
    const offset = 1 + (G.activeResolution.nestedCount || 0);
    G.pendingAbilities.splice(offset, 0, instance);
    G.activeResolution.nestedCount = (G.activeResolution.nestedCount || 0) + 1;
  } else {
    G.pendingAbilities.push(instance);
  }
}
