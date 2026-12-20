import { CardInstance, Field, GameState, ReplacementEffectAction } from '@core-types';
import { ResolverContext } from '../../types';
import { getPower } from '../../queries';
import { isTargetProtected } from '../../queries/isTargetProtected';
import { isImmobileLineMovement } from '../../queries/isImmobileLineMovement';
import { conditionsMet } from '../../queries/conditions';
import { getPassiveAbilities, isTimingActive } from '../../queries/evaluatePassiveEffects';
import { isAbilitySuppressed } from '../../queries/isAbilitySuppressed';
import { findCardById } from '../../queries';
import { applyDoubleAttack } from '../../../atoms';
import { executeBattleDefeat } from '../../../movement/movement';
import { ResolutionResult, CombatResolutionResult } from '../../types';
import { isCardAbilitiesSuppressed } from '../../../selectors/cardRuntime';
import type { BattleDefeatRequest } from '../../../movement/contracts';
import { fieldEffectSources, liveEffectProviders } from '../../queries/liveEffectProviders';
import { matchesRestrictions } from '../../queries/matchesRestrictions';
import { someResolvedFieldEffect } from '../../resolvedFieldEffects';

/**
 * Handles shared combat resolution logic: power comparison, sideline, impact, doubleAttack.
 * Extracted to unify resolveBattle and resolveSnipe.
 */
export function resolveCombatResult(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  defenderField: Field,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
): CombatResolutionResult & { impactDamageDealt: boolean; battleResult: 'win' | 'loss' } {
  const attackerOwnerId = G.combatState?.attackerId || undefined;
  const attackerPower = getPower(attacker, G, attackerOwnerId, attackerOwnerId);
  // currentPlayer is the attacker on both the normal battle and Snipe paths.
  // Resolve the blocker's owner from its location, separately from whose turn it is.
  const blockerPower = getPower(blocker, G, undefined, attackerOwnerId);
  G.combatState.battlePower = { attacker: attackerPower, defender: blockerPower };
  const isWin = attackerPower >= blockerPower;

  if (isWin) {
    return handleWin(G, attacker, blocker, defenderField, currentPlayer, playOrder, ctx);
  } else {
    return handleLoss(G, attacker, blocker, currentPlayer);
  }
}

function handleWin(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  defenderField: Field,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
): ResolutionResult & { impactDamageDealt: boolean; battleResult: 'win' } {
  const moveResult = applyWinMove(
    G,
    attacker,
    blocker,
    defenderField,
    currentPlayer,
    playOrder,
    ctx,
  );
  if (moveResult.status === 'WAITING_FOR_INPUT') {
    return moveResult;
  }

  finishWinningBattle(G, attacker, blocker, currentPlayer);

  return {
    playerId: currentPlayer,
    impactDamageDealt: false,
    status: 'COMPLETE' as const,
    battleResult: 'win' as const,
  };
}

/**
 * Battle-defeat sidelines must carry real turn attribution. Combat often calls
 * movement with no resolver ctx; synthesize one so triggerContext.turnPlayerId
 * is the combat attacker (the turn player) and never the card owner.
 */
function withBattleTurnPlayerId(
  ctx: ResolverContext | undefined,
  attackerOwnerId: string,
): ResolverContext {
  const triggerContext = {
    playerId: ctx?.triggerContext?.playerId ?? attackerOwnerId,
    ...ctx?.triggerContext,
    turnPlayerId: ctx?.triggerContext?.turnPlayerId ?? attackerOwnerId,
  };
  return { ...ctx, triggerContext };
}

function applyWinMove(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  defenderField: Field,
  currentPlayer: string,
  playOrder: string[],
  ctx?: ResolverContext,
): ResolutionResult & { impactDamageDealt: boolean; battleResult: 'win' } {
  const attackerOwnerId = G.combatState?.attackerId || currentPlayer;
  const { destination, replacementSourceId } = getBattleLossMove(
    G,
    attacker,
    blocker,
    attackerOwnerId,
  );
  if (
    destination === 'stay' ||
    isBattleSidelinePrevented(G, blocker, destination, attackerOwnerId)
  ) {
    return {
      playerId: currentPlayer,
      impactDamageDealt: false,
      status: 'COMPLETE' as const,
      battleResult: 'win' as const,
    };
  }

  const moveResult = executeBattleDefeat(G, {
    cardId: blocker.gameCardId,
    destination,
    replacementSourceId,
    context: withBattleTurnPlayerId(ctx, attackerOwnerId),
  });

  if (moveResult.kind === 'pending' && moveResult.resolution.status === 'WAITING_FOR_INPUT') {
    return {
      ...moveResult.resolution,
      impactDamageDealt: false,
      battleResult: 'win' as const,
    };
  }

  return {
    playerId: currentPlayer,
    impactDamageDealt: false,
    status: 'COMPLETE' as const,
    battleResult: 'win' as const,
  };
}

function getBattleLossMove(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  attackerOwnerId: string,
): { destination: BattleLossDestination; replacementSourceId?: string } {
  const blockerOwnerId =
    attackerOwnerId === G.playerId ? (G.playerTwoId ?? '1') : (G.playerId ?? '0');
  const candidate = getBattleLossReplacementCandidate(
    G,
    attacker,
    blocker,
    attackerOwnerId,
    blockerOwnerId,
  );
  return finalizeBattleLossMove(G, blocker, attacker, candidate);
}

function finalizeBattleLossMove(
  G: GameState,
  blocker: CardInstance,
  attacker: CardInstance,
  candidate: BattleLossReplacementCandidate | undefined,
): { destination: BattleLossDestination; replacementSourceId?: string } {
  const destination = candidate?.destination ?? 'sidelined';
  if (destination === 'energyLine' && isImmobileLineMovement(G, blocker, 'energyLine')) {
    return { destination: 'sidelined' };
  }
  if (destination === 'sidelined') return { destination };
  return { destination, replacementSourceId: candidate?.sourceCardId ?? attacker.gameCardId };
}

/** Only rewrite an existing return from this winning character. Re-read the
 * field at battle resolution so a provider leaving play cannot leave a grant. */
function rewritesBattleHandReturn(G: GameState, attacker: CardInstance, playerId: string): boolean {
  for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
    const providers = liveEffectProviders(
      G,
      source,
      { playerId, turnPlayerId: playerId },
      {
        route: 'crossCard',
        selectAction: (action) =>
          action.type === 'replacementEffect' && action.effectType === 'battleLossHandToDeckBottom',
        allowsOperation: (action) =>
          action.type === 'replacementEffect' &&
          matchesRestrictions(attacker, action.restrictions, {
            G,
            playerId,
            sourceCardId: source.gameCardId,
            skipProtectionCheck: true,
          }),
      },
    );
    if (!providers.next().done) return true;
  }
  return false;
}

function getBattleLossReplacementCandidate(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  attackerOwnerId: string,
  blockerOwnerId: string,
): BattleLossReplacementCandidate | undefined {
  if (G.combatState.battleLossStayCardId === blocker.gameCardId) {
    return { destination: 'stay', sourceCardId: blocker.gameCardId };
  }

  let winnerDestination =
    getFieldEffectBattleLossDestination(G, attacker) ??
    getPassiveBattleLossDestination(G, attacker, attackerOwnerId);
  if (winnerDestination === 'hand' && rewritesBattleHandReturn(G, attacker, attackerOwnerId))
    winnerDestination = 'deck';
  const winnerCandidate = winnerDestination
    ? { destination: winnerDestination, sourceCardId: attacker.gameCardId }
    : undefined;
  const loserSelfCandidate = getLoserSelfBattleLossDestination(
    G,
    attacker,
    blocker,
    attackerOwnerId,
    blockerOwnerId,
  );
  const eligibleLoserSelfCandidate =
    loserSelfCandidate &&
    !(
      loserSelfCandidate.destination === 'energyLine' &&
      isImmobileLineMovement(G, blocker, 'energyLine')
    )
      ? loserSelfCandidate
      : undefined;

  // Provisional ruling: an eligible loser-owned self replacement overrides a
  // winner-owned battle-loss destination. Revisit this precedence when the
  // official ruling for this case is confirmed.
  return eligibleLoserSelfCandidate ?? winnerCandidate;
}

type BattleLossReplacementCandidate = {
  destination: Exclude<BattleLossDestination, 'sidelined'>;
  sourceCardId: string;
};

function getLoserSelfBattleLossDestination(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  turnPlayerId: string,
  blockerOwnerId: string,
): BattleLossReplacementCandidate | undefined {
  if (isCardAbilitiesSuppressed(blocker, G)) return undefined;

  const staysThisBattle = someResolvedFieldEffect(
    G,
    'replacementEffect',
    (effect) =>
      effect.effectType === 'battleLossStays' &&
      effect.duration === 'attack' &&
      effect.sourceCardId === blocker.gameCardId &&
      effect.playerId === blockerOwnerId,
  );
  if (staysThisBattle) return { destination: 'stay', sourceCardId: blocker.gameCardId };

  const combatContext = {
    playerId: blockerOwnerId,
    turnPlayerId,
    attackerCardId: attacker.gameCardId,
    blockerCardId: blocker.gameCardId,
  };

  for (const ability of getPassiveAbilities(blocker, G)) {
    if (isAbilitySuppressed(blocker, ability, G, 'card')) continue;
    if (!isTimingActive(ability, blockerOwnerId, turnPlayerId)) continue;
    if (!conditionsMet(G, ability, blocker.gameCardId, blockerOwnerId, combatContext)) {
      continue;
    }

    for (const action of ability.actions) {
      if (getReplacementEffectType(action) !== 'battleLossToEnergyLineSelf') {
        continue;
      }
      if (!conditionsMet(G, action, blocker.gameCardId, blockerOwnerId, combatContext)) {
        continue;
      }
      return {
        destination: 'energyLine',
        sourceCardId: blocker.gameCardId,
      };
    }
  }

  return undefined;
}

function isBattleSidelinePrevented(
  G: GameState,
  blocker: CardInstance,
  destination: BattleLossDestination,
  attackerOwnerId: string,
): boolean {
  return (
    destination === 'sidelined' &&
    isTargetProtected(G, blocker, undefined, attackerOwnerId, 'sideline', undefined, 'battle')
  );
}

type BattleLossDestination = BattleDefeatRequest['destination'] | 'stay';

function getFieldEffectBattleLossDestination(
  G: GameState,
  attacker: CardInstance,
): Exclude<BattleLossDestination, 'sidelined'> | undefined {
  for (const effect of G.fieldEffects) {
    const destination = getBattleLossReplacementDestination(effect);
    if (!destination || effect.sourceCardId !== attacker.gameCardId) continue;

    const sourceCard = findCardById(G, effect.sourceCardId);
    if (sourceCard && !isCardAbilitiesSuppressed(sourceCard, G)) {
      return destination;
    }
  }

  return undefined;
}

function getPassiveBattleLossDestination(
  G: GameState,
  attacker: CardInstance,
  attackerOwnerId: string,
): Exclude<BattleLossDestination, 'sidelined'> | undefined {
  if (isCardAbilitiesSuppressed(attacker, G)) return undefined;

  for (const ability of getPassiveAbilities(attacker, G)) {
    if (isAbilitySuppressed(attacker, ability, G)) continue;
    if (!isTimingActive(ability, attackerOwnerId, attackerOwnerId)) continue;
    if (!conditionsMet(G, ability, attacker.gameCardId, attackerOwnerId)) continue;

    for (const action of ability.actions) {
      const destination = getBattleLossReplacementDestination(action);
      if (destination && conditionsMet(G, action, attacker.gameCardId, attackerOwnerId)) {
        return destination;
      }
    }
  }

  return undefined;
}

type ReplacementEffectFieldEffect = Extract<
  GameState['fieldEffects'][number],
  { type: 'replacementEffect' }
>;
type EffectShape = ReplacementEffectAction | ReplacementEffectFieldEffect | { type: string };
function getReplacementEffectType(action: EffectShape): string | undefined {
  if (action.type !== 'replacementEffect' || !('effectType' in action)) {
    return undefined;
  }

  return action.effectType;
}

function getBattleLossReplacementDestination(
  action: EffectShape,
): Exclude<BattleLossDestination, 'sidelined'> | undefined {
  switch (getReplacementEffectType(action)) {
    case 'battleLossToEnergyLine':
      return 'energyLine';
    case 'battleLossToEnergyLineSelf':
      return undefined;
    case 'battleLossToRemoval':
      return 'removal';
    case 'battleLossToDeckBottom':
      return 'deck';
    case 'battleLossToHand':
      return 'hand';
    case 'battleLossStays':
      return 'stay';
    default:
      return undefined;
  }
}

export function finishWinningBattle(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  currentPlayer: string,
): void {
  G.turnHistory.events.push({
    type: 'battleResolved',
    result: 'win',
    attackerId: attacker.gameCardId,
    blockerId: blocker.gameCardId,
    ...(G.combatState.battlePower && { power: G.combatState.battlePower }),
    playerId: currentPlayer,
  });

  applyDoubleAttack(G, attacker);
}

function handleLoss(
  G: GameState,
  attacker: CardInstance,
  blocker: CardInstance,
  currentPlayer: string,
): ResolutionResult & { impactDamageDealt: boolean; battleResult: 'loss' } {
  applyDoubleAttack(G, attacker);

  G.turnHistory.events.push({
    type: 'battleResolved',
    result: 'loss',
    attackerId: attacker.gameCardId,
    blockerId: blocker.gameCardId,
    ...(G.combatState.battlePower && { power: G.combatState.battlePower }),
    playerId: currentPlayer,
  });

  if (G.combatState) {
    G.combatState.lifeToTarget = 0;
    G.combatState.targetedLife = [];
  }

  return {
    playerId: currentPlayer,
    impactDamageDealt: false,
    status: 'COMPLETE' as const,
    battleResult: 'loss' as const,
  };
}
