import { ConditionBranch, ConditionHandler } from './types';
import { findCardById } from '../queries/findCardById';
import { matchesRestrictions } from '../queries/matchesRestrictions';

/** Evaluates only the direct base selected by a Raid top's `raidedCard` id. */
export const directRaidBaseRestrictionHandler: ConditionHandler<
  ConditionBranch<'directRaidBaseRestriction'>
> = (G, condition, sourceCardId, playerId, context) => {
  const raidTop = findCardById(G, sourceCardId);
  if (!raidTop?.isRaided || !raidTop.raidedCard || !raidTop.cardsUnder) return false;

  const [directBase] = raidTop.cardsUnder;
  if (!directBase || directBase.gameCardId !== raidTop.raidedCard) return false;

  return matchesRestrictions(directBase, condition.restrictions, {
    G,
    playerId,
    sourceCardId,
    effectivePower:
      context?.completedRaidCardId === sourceCardId ? context.raidBasePower : undefined,
    skipProtectionCheck: true,
  });
};
