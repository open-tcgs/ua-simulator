import type { CardAbility } from '../../../types/actions/publicTypes';
import type { CardInstance } from '../../../types/card/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { getPlayerField } from './getPlayerField';
import { isLegalBlocker } from './isLegalBlocker';
import { hasMustBlockIfAble } from './cardKeywords';
import { isResting } from '../../selectors/cardRuntime';
import { getAttacker } from './getAttacker';
import { getPower } from './getPower';
import { liveEffectAbilities } from './liveEffectProviders';
import { resolvedFieldEffects } from '../resolvedFieldEffects';

export function canSkipBlock(G: GameState, playerId: string): boolean {
  if (getRequiredBlockerIdsForCurrentAttack(G, playerId).length > 0) {
    return false;
  }

  if (!G.combatState?.forceBlockActive) {
    return true;
  }

  const field = getPlayerField(G, playerId);
  const hasLegalBlocker = field.frontLine.some(
    (card) => !isResting(card) && isLegalBlocker(G, card, playerId, G.combatState),
  );

  return !hasLegalBlocker;
}

export function getRequiredBlockerIdsForCurrentAttack(G: GameState, playerId: string): string[] {
  const attackerCardId = getCurrentAttackerCardId(G);
  if (!attackerCardId) return [];

  const field = getPlayerField(G, playerId);
  const eligibleBlockers = field.frontLine.filter(
    (card): card is NonNullable<typeof card> =>
      !!card && !isResting(card) && isLegalBlocker(G, card, playerId, G.combatState),
  );
  const { allowedBlockers, hasRequiredBp } = getAllowedBlockers(G, playerId, eligibleBlockers);
  const allowedIds = new Set(allowedBlockers.map((card) => card.gameCardId));

  const pairedIds = [...resolvedFieldEffects(G, 'forceBlockPair')]
    .filter((effect) => effect.attackerCardId === attackerCardId)
    .map((effect) => effect.blockerCardId)
    .filter((blockerCardId) => allowedIds.has(blockerCardId));
  const mandatoryIds = pairedIds.concat(
    getMustBlockIfAbleIds(G, playerId).filter((cardId) => allowedIds.has(cardId)),
  );
  if (mandatoryIds.length > 0) return [...new Set(mandatoryIds)];

  return hasRequiredBp ? allowedBlockers.map((card) => card.gameCardId) : [];
}

function getAllowedBlockers(G: GameState, playerId: string, eligibleBlockers: CardInstance[]) {
  const attacker = getAttacker(G);
  if (!attacker?.gameCardId) return { allowedBlockers: eligibleBlockers, hasRequiredBp: false };
  const turnPlayerId = G.combatState?.attackerId ?? playerId;
  const requirements = Array.from(
    liveEffectAbilities(
      G,
      attacker,
      { playerId: turnPlayerId },
      {
        route: 'self',
        selectAbility: (ability) =>
          ability.timing === 'continuous' && ability.blockingRequirement !== undefined,
      },
    ),
    (ability) => ability.blockingRequirement!,
  );
  if (requirements.length === 0) return { allowedBlockers: eligibleBlockers, hasRequiredBp: false };

  const blockers = eligibleBlockers.map((card) => ({
    card,
    bp: getPower(card, G, playerId, turnPlayerId),
  }));
  const attackerBp = requirements.some(({ bp }) => bp === 'higherThanAttacker')
    ? getPower(attacker, G, turnPlayerId, turnPlayerId)
    : undefined;
  const required = getBpRequiredBlockers(blockers, attackerBp, requirements);
  return required.length
    ? { allowedBlockers: required.map(({ card }) => card), hasRequiredBp: true }
    : { allowedBlockers: eligibleBlockers, hasRequiredBp: false };
}

function getBpRequiredBlockers(
  blockers: { card: CardInstance; bp: number }[],
  minimumExclusive: number | undefined,
  requirements: NonNullable<CardAbility['blockingRequirement']>[],
) {
  let required =
    minimumExclusive === undefined ? [] : blockers.filter(({ bp }) => bp > minimumExclusive);
  // Retain the established higher-BP obligation when the two sets are disjoint.
  for (const requirement of requirements) {
    if (requirement.bp !== 'atMost') continue;
    const capped = (required.length ? required : blockers).filter(
      ({ bp }) => bp <= requirement.value,
    );
    if (capped.length > 0) required = capped;
  }
  return required;
}

function getMustBlockIfAbleIds(G: GameState, playerId: string): string[] {
  const field = getPlayerField(G, playerId);
  const turnPlayerId = G.combatState?.attackerId ?? playerId;
  return field.frontLine
    .filter((card) => !!card && hasMustBlockIfAble(card, G, turnPlayerId))
    .filter((card) => !isResting(card) && isLegalBlocker(G, card, playerId, G.combatState))
    .map((card) => card!.gameCardId);
}

function getCurrentAttackerCardId(G: GameState): string | undefined {
  return getAttacker(G)?.gameCardId;
}
