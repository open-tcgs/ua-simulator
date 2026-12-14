import { GameState } from '@core-types';

export function markNamedAbilityUsed(G: GameState, playerId: string, name: string): void {
  G.turnHistory.usedNamedAbilities.push(`${playerId}:${name}`);
}
