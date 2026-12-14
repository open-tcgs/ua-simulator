import { CombatState, GameState } from '@core-types';
export function newCombatState(): CombatState {
  return {
    attackerIndex: null,
    attackerId: null,
    blockerIndex: null,
    targetedLife: [],
    lifeToTarget: 0,
    targetedPlayer: '',
    snipeTargetIndex: null,
    attackerZone: 'frontLine',
    phase: 'ATTACK_DECLARATION',
  };
}

export function hasPendingTriggers(G: GameState): boolean {
  return (
    G.triggerBuffer.length > 0 ||
    G.pendingAbilities.length > 0 ||
    (G.lifeTriggerWindows?.length ?? 0) > 0
  );
}

export function getPlayOrder(cs: CombatState): [string, string] {
  return [cs.attackerId!, cs.targetedPlayer];
}

export function getOpponentId(currentPlayer: string, playOrder: [string, string]): string {
  const [playerOne, playerTwo] = playOrder;
  return currentPlayer === playerOne ? playerTwo : playerOne;
}
