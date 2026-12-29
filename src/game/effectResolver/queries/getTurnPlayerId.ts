import type { GameState } from '@core-types';

/**
 * Shared turn-player resolution.
 *
 * Precedence (fail-closed after these):
 * 1. explicit triggerContext.turnPlayerId
 * 2. active resolution turnPlayerId
 * 3. combat attacker (the turn player during battle)
 * 4. live state turnPlayerId
 *
 * Never falls back to card owner, activeResolution.playerId, or static G.playerId.
 * Callers that need a player identity for non-turn systems must supply their own fallback.
 */
export function getTurnPlayerId(
  G: GameState,
  triggerContext?: { turnPlayerId?: string } | null,
): string | undefined {
  return (
    triggerContext?.turnPlayerId ??
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    G.turnPlayerId ??
    undefined
  );
}
