import type { TurnHistory } from '../../../types/gameState/turnHistory';

export function getPlayerAttackCount(history: TurnHistory, playerId: string): number {
  return (
    history.attackCountByPlayer?.[playerId] ??
    history.events.filter((event) => event.type === 'attackDeclared' && event.playerId === playerId)
      .length
  );
}
