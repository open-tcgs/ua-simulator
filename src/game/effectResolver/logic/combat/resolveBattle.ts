import { GameState } from '@core-types';
import { CombatResolutionResult, ResolverContext } from '../../types';
import { getUnitFromLine, getOpponentField, getAttacker } from '../../queries';
import { applyDoubleBlock } from '../../../atoms';
import { resolveCombatResult } from './resolveCombatResult';
import { hasPendingTriggers } from './utils';

/**
 * Orchestrates the resolution of a battle between an attacker and a blocker.
 * Extracted from combatOrchestration.ts.
 */
export function resolveBattle(
  G: GameState,
  blockerIndex: number,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
): CombatResolutionResult {
  const defenderField = getOpponentField(G, currentPlayer);
  const blocker = getUnitFromLine(blockerIndex, 'frontLine', defenderField);
  const attacker = getAttacker(G);

  if (!attacker || !blocker) {
    if (G.combatState) G.combatState.attackerIndex = null;
    return {
      playerId: currentPlayer,
      abilitiesTriggered: false,
      combatEnded: true,
      invalid: true,
      impactDamageDealt: false,
      battleResult: undefined,
      status: 'INVALID' as const,
    };
  }

  // Direct battle callers can skip declaration. A declared blocker has already
  // rested and may have switched back to active during the trigger window.
  if (G.combatState.blockerCardId !== blocker.gameCardId) {
    blocker.restForDuration = Math.max(blocker.restForDuration, 1);
  }
  G.turnHistory.blockCount[blocker.gameCardId] =
    (G.turnHistory.blockCount[blocker.gameCardId] || 0) + 1;

  const result = resolveCombatResult(
    G,
    attacker,
    blocker,
    defenderField,
    currentPlayer,
    playOrder,
    ctx,
  );
  applyDoubleBlock(G, blocker);

  // Stash blockerCardId so handleResolvingEndTriggers can pass it
  // to onAttackEnd context. The blocker may be sidelined by then.
  G.combatState.blockerCardId = blocker.gameCardId;

  return createCompleteResult(result, G, currentPlayer);
}
function createCompleteResult(
  result: CombatResolutionResult,
  G: GameState,
  playerId: string,
): CombatResolutionResult {
  if (result.status === 'WAITING_FOR_INPUT') {
    return {
      ...result,
      status: 'WAITING_FOR_INPUT',
      stage: result.stage!,
      playerId: result.playerId,
      abilitiesTriggered: hasPendingTriggers(G),
      combatEnded: false,
      invalid: false,
    };
  }

  return {
    ...result,
    status: 'COMPLETE',
    playerId: playerId,
    abilitiesTriggered: hasPendingTriggers(G),
    combatEnded: false,
    invalid: false,
  };
}
