import { GameState } from '@core-types';
import { CombatResolutionResult, ResolutionResult, ResolverContext } from '../../../types';
import { getPlayOrder } from '../utils';
import { resolveSnipe } from '../resolveSnipe';
import { resolveBattle } from '../resolveBattle';
import { getAttacker, getImpactValue, getPlayerField, hasNullifyImpact } from '../../../queries';
import { finishWinningBattle } from '../resolveCombatResult';

function hasNullifyImpactAtBattleResolution(G: GameState): boolean | undefined {
  const { blockerIndex, snipeTargetIndex, targetedPlayer } = G.combatState;
  const battleTargetIndex =
    snipeTargetIndex === null || snipeTargetIndex === undefined
      ? blockerIndex
      : getCurrentSnipeTargetIndex(G);
  if (battleTargetIndex === null || battleTargetIndex === undefined) return undefined;

  const battleTarget = getPlayerField(G, targetedPlayer).frontLine[battleTargetIndex];
  if (!battleTarget) return undefined;

  const turnPlayerId = G.combatState.attackerId ?? targetedPlayer;
  return hasNullifyImpact(battleTarget, G, turnPlayerId);
}

function getImpactAtBattleResolution(G: GameState): number {
  const attacker = getAttacker(G);
  return attacker && !G.combatState.blockerHadNullifyImpact ? getImpactValue(attacker, G) : 0;
}

function getCurrentSnipeTargetIndex(G: GameState): number | undefined {
  const { snipeTargetIndex, snipeTargetCardId, targetedPlayer } = G.combatState;
  if (snipeTargetIndex === null || snipeTargetIndex === undefined) return undefined;
  if (!snipeTargetCardId) return snipeTargetIndex;

  const currentIndex = getPlayerField(G, targetedPlayer).frontLine.findIndex(
    (card) => card.gameCardId === snipeTargetCardId,
  );
  return currentIndex >= 0 ? currentIndex : undefined;
}

function finishBattleBeforeFieldReplacement(
  G: GameState,
  attackerId: string | null | undefined,
  battleTargetIndex: number | null | undefined,
): void {
  if (attackerId === null || attackerId === undefined) return;
  if (battleTargetIndex === null || battleTargetIndex === undefined) return;

  const attacker = getAttacker(G);
  const blocker = getPlayerField(G, G.combatState.targetedPlayer).frontLine[battleTargetIndex];
  if (!attacker || !blocker) return;

  finishWinningBattle(G, attacker, blocker, attackerId);
  G.combatState.phase = 'RESOLVING_ATTACK_WIN_TRIGGERS';
}

function isWinningBattleAwaitingFieldReplacement(
  G: GameState,
  result: CombatResolutionResult,
): boolean {
  return (
    result.battleResult === 'win' &&
    result.stage === 'pickFieldReplacement' &&
    G.pendingPlayCard !== undefined
  );
}

function resolveBattleTarget(
  G: GameState,
  playOrder: string[],
  ctx?: ResolverContext,
): CombatResolutionResult | undefined {
  const { blockerIndex, blockerCardId, snipeTargetIndex, attackerId } = G.combatState;
  if (snipeTargetIndex !== null && snipeTargetIndex !== undefined) {
    const currentTargetIndex = getCurrentSnipeTargetIndex(G);
    if (currentTargetIndex === undefined) {
      G.combatState.phase = 'RESOLVING_END_TRIGGERS';
      return undefined;
    }
    return resolveSnipe(
      G,
      G.combatState.attackerIndex!,
      currentTargetIndex,
      attackerId!,
      playOrder,
      ctx,
    );
  }
  if (blockerIndex !== null && blockerIndex !== undefined) {
    return resolveBattle(G, blockerIndex, attackerId!, playOrder, ctx);
  }

  // When Blocking or When Blocked effects can remove a declared blocker before battle.
  G.combatState.phase = blockerCardId ? 'RESOLVING_END_TRIGGERS' : 'DAMAGE_RESOLUTION';
  return undefined;
}

export function handleBattleResolution(
  G: GameState,
  _triggerPlayerId: string,
  ctx?: ResolverContext,
): ResolutionResult | void {
  const { blockerIndex, snipeTargetIndex, attackerId } = G.combatState;
  const playOrder = getPlayOrder(G.combatState);

  // Capture the effective keyword before the blocker can leave the field and
  // lose its temporary grants or move outside the reach of suppression effects.
  G.combatState.blockerHadNullifyImpact = hasNullifyImpactAtBattleResolution(G);
  const impact = getImpactAtBattleResolution(G);
  const res = resolveBattleTarget(G, playOrder, ctx);
  if (!res) return;

  if (res.battleResult) G.combatState.battleResult = res.battleResult;
  if (res.battleResult === 'win') G.combatState.impactAtBattleWin = impact;

  if (res.status === 'WAITING_FOR_INPUT') {
    // A forced battle-loss move to a full field line waits for the owner to
    // choose a replacement. The blocker is still in the front line while
    // that decision is pending; after it moves, the combat state clears its
    // blocker index. Finish the battle now so resuming cannot reclassify it
    // as an unblocked attack.
    if (isWinningBattleAwaitingFieldReplacement(G, res)) {
      const currentSnipeTargetIndex =
        snipeTargetIndex === null || snipeTargetIndex === undefined
          ? undefined
          : getCurrentSnipeTargetIndex(G);
      finishBattleBeforeFieldReplacement(G, attackerId, currentSnipeTargetIndex ?? blockerIndex);
    }
    const result: ResolutionResult = {
      status: 'WAITING_FOR_INPUT',
      stage: res.stage,
      playerId: res.playerId,
    };
    return result;
  }

  if (res.status === 'INVALID') {
    // A trigger window can remove the declared attacker or blocker before
    // battle resolves. That invalidates this battle, not the surrounding
    // combat FSM: continue through its cleanup phases so the caller does
    // not remain in an already-resolved ability stage.
    G.combatState.phase = 'RESOLVING_LIFE_TRIGGERS';
    return { status: 'COMPLETE', playerId: _triggerPlayerId };
  }

  advancePostBattlePhase(G, res.battleResult);
  const finalResult: ResolutionResult = {
    status: 'COMPLETE',
    playerId: _triggerPlayerId,
  };
  return finalResult;
}

function advancePostBattlePhase(
  G: GameState,
  result: CombatResolutionResult['battleResult'],
): void {
  if (result === 'win') {
    G.combatState.phase = 'RESOLVING_ATTACK_WIN_TRIGGERS';
    return;
  }
  const defenderWon = result === 'loss' && !!G.combatState.blockerCardId;
  G.combatState.phase = defenderWon ? 'RESOLVING_BLOCK_WIN_TRIGGERS' : 'RESOLVING_LIFE_TRIGGERS';
}
