import { GameState } from '@core-types';
import { CombatResolutionResult, ResolverContext } from '../../types';
import { getUnitFromLine, getOpponentField, getAttacker } from '../../queries';
import { resolveCombatResult } from './resolveCombatResult';
import { hasPendingTriggers } from './utils';

export function resolveSnipe(
  G: GameState,
  attackerIndex: number,
  targetIndex: number,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
): CombatResolutionResult {
  const { attacker, blocker, defenderField } = getParticipants(
    G,
    attackerIndex,
    targetIndex,
    currentPlayer,
  );

  if (!attacker || !blocker) {
    return handleInvalidParticipants(G, currentPlayer);
  }

  const res = resolveCombatResult(
    G,
    attacker,
    blocker,
    defenderField,
    currentPlayer,
    playOrder,
    ctx,
  );

  // Stash blockerCardId so handleResolvingEndTriggers can pass it
  // to onAttackEnd context. The blocker may be sidelined by then.
  G.combatState.blockerCardId = blocker.gameCardId;

  return buildSnipeResult(G, res, currentPlayer);
}

function handleInvalidParticipants(G: GameState, currentPlayer: string): CombatResolutionResult {
  if (G.combatState) G.combatState.attackerIndex = null;
  return {
    playerId: currentPlayer,
    combatEnded: true,
    status: 'INVALID' as const,
    invalid: true,
    abilitiesTriggered: false,
    impactDamageDealt: false,
    battleResult: 'win' as const, // dummy
  };
}

function buildSnipeResult(
  G: GameState,
  res: CombatResolutionResult,
  currentPlayer: string,
): CombatResolutionResult {
  const common = {
    playerId: res.playerId ?? currentPlayer,
    impactDamageDealt: res.impactDamageDealt,
    battleResult: res.battleResult,
    abilitiesTriggered: hasPendingTriggers(G),
    invalid: false,
    combatEnded: false,
  };

  if (res.status === 'WAITING_FOR_INPUT') {
    return {
      ...common,
      status: 'WAITING_FOR_INPUT',
      stage: res.stage!,
    };
  }

  return {
    ...common,
    status: 'COMPLETE',
  };
}

function getParticipants(
  G: GameState,
  _attackerIndex: number,
  targetIndex: number,
  currentPlayer: string,
) {
  const defenderField = getOpponentField(G, currentPlayer);
  const attacker = getAttacker(G);
  const blocker = getUnitFromLine(targetIndex, 'frontLine', defenderField);
  return { attacker, blocker, defenderField };
}
