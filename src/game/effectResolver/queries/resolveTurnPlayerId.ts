import type { GameState } from '@core-types';

type TurnContext = {
  turnPlayerId?: string;
  playerId?: string;
} | null | undefined;

/**
 * Best-effort resolution of the current turn player from in-game evidence.
 *
 * Explicit trigger context wins. An in-progress attack identifies the turn
 * player (attacks only happen on the attacker's turn; combat state is reset
 * when combat ends). Otherwise fall back to the ambient resolution and
 * finally the acting player.
 */
export function resolveTurnPlayerId(
  G: GameState,
  context?: TurnContext,
  fallbackPlayerId?: string,
): string {
  const combatAttacker = G.combatState ? G.combatState.attackerId : null;
  const ambientTurn = G.activeResolution ? G.activeResolution.turnPlayerId : undefined;
  const contextTurn = context ? context.turnPlayerId : undefined;
  const contextPlayer = context ? context.playerId : undefined;
  const candidates = [contextTurn, combatAttacker, ambientTurn, contextPlayer, G.playerId, fallbackPlayerId];
  for (const candidate of candidates) {
    if (candidate) return candidate;
  }
  return '0';
}
