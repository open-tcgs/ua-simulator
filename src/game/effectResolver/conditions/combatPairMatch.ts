import { CardInstance, CardCondition } from '@core-types';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionHandler } from './types';

type CombatPairMatchCondition = Extract<CardCondition, { type: 'combatPairMatch' }>;

type ParticipantMatch = CombatPairMatchCondition['attacker'];
type CombatPair = {
  attacker: CardInstance;
  blocker: CardInstance;
};

function participantMatches(
  card: CardInstance,
  match: ParticipantMatch | undefined,
  sourceCardId: string,
  playerId: string,
  G: Parameters<ConditionHandler>[0],
): boolean {
  if (!match) return true;
  if (match === 'source') return card.gameCardId === sourceCardId;

  return matchesRestrictions(card, match, {
    G,
    playerId,
    sourceCardId,
    skipProtectionCheck: true,
  });
}

function wasParticipantChosenBySourceThisTurn(
  card: CardInstance,
  sourceCardId: string,
  playerId: string,
  G: Parameters<ConditionHandler>[0],
): boolean {
  return G.turnHistory.events.some(
    (event) =>
      event.type === 'abilityTargetChosen' &&
      event.targetCardId === card.gameCardId &&
      event.sourcePlayerId === playerId &&
      event.sourceCardId === sourceCardId,
  );
}

function resolveCombatPair(
  G: Parameters<ConditionHandler>[0],
  context: Parameters<ConditionHandler>[4],
): CombatPair | undefined {
  const attackerId = context?.attackerCardId;
  const blockerId = context?.blockerCardId;
  if (!attackerId || !blockerId) return undefined;

  const attacker = findCardById(G, attackerId);
  const blocker = findCardById(G, blockerId);
  if (!attacker || !blocker) return undefined;

  return { attacker, blocker };
}

function chosenFlagsMatch(
  G: Parameters<ConditionHandler>[0],
  condition: CombatPairMatchCondition,
  pair: CombatPair,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (
    condition.attackerChosenBySourceThisTurn &&
    !wasParticipantChosenBySourceThisTurn(pair.attacker, sourceCardId, playerId, G)
  ) {
    return false;
  }

  if (
    condition.blockerChosenBySourceThisTurn &&
    !wasParticipantChosenBySourceThisTurn(pair.blocker, sourceCardId, playerId, G)
  ) {
    return false;
  }

  return true;
}

export const combatPairMatchHandler: ConditionHandler<CombatPairMatchCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const pair = resolveCombatPair(G, context);
  if (!pair) return false;

  return (
    participantMatches(pair.attacker, condition.attacker, sourceCardId, playerId, G) &&
    participantMatches(pair.blocker, condition.blocker, sourceCardId, playerId, G) &&
    chosenFlagsMatch(G, condition, pair, sourceCardId, playerId)
  );
};
