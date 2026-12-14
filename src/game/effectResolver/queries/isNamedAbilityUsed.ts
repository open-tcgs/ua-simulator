import type { GameState } from '../../../types/gameState/state';

export function isNamedAbilityUsed(
  G: GameState,
  playerId: string,
  name: string,
  maxUses = 1,
): boolean {
  const key = playerId + ':' + name;
  const uses = G.turnHistory.usedNamedAbilities ?? [];
  if (maxUses === 1) return uses.includes(key);
  return uses.filter((use) => use === key).length >= maxUses;
}
