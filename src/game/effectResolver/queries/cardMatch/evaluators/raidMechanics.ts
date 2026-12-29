import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { hasGrantedRaidTargetAbility, isPrintedRaidCard, isRaidTargetMatch } from '@engine/utils';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { isRaidPrerequisitesMet } from '../../checkRaidPrerequisites';
import { findCardById } from '../../findCardById';
import { getPlayerField } from '../../getPlayerField';
import { hasRaidTargets } from '../../hasRaidTargets';
import { logMatchFail } from '../matchLogger';
import { checkFrozenRestriction, checkRestingRestriction } from './physicalStatus';
import { getEffectiveCardName } from '../../getEffectiveCardName';

export function checkRaidAndResting(card: CardInstance, r: CardRestrictions): boolean {
  if (r.excludeRaid && isPrintedRaidCard(resolveCardDefinition(card))) {
    logMatchFail(card, `excludeRaid (is a raid card)`);
    return false;
  }
  if (!checkHasRaidRestriction(card, r)) return false;
  if (!checkRestingRestriction(card, r)) return false;
  if (!checkFrozenRestriction(card, r)) return false;
  if (r.isRaided !== undefined && !!card.isRaided !== r.isRaided) {
    logMatchFail(card, `isRaided (expected ${r.isRaided}, got ${card.isRaided})`);
    return false;
  }
  return true;
}

export function checkHasRaidRestriction(card: CardInstance, r: CardRestrictions): boolean {
  if (r.hasRaid === undefined) return true;

  const cardHasRaid = isPrintedRaidCard(resolveCardDefinition(card));
  if (cardHasRaid === r.hasRaid) return true;

  logMatchFail(card, `hasRaid (expected ${r.hasRaid})`);
  return false;
}

export function checkCanRaid(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: {
    G?: GameState;
    playerId?: string;
    raidAdmission?: (raidCard: CardInstance, targetZone: 'frontLine' | 'energyLine') => boolean;
  },
): boolean {
  if (!restrictions.canRaid) return true;
  if (
    !context.G ||
    !context.playerId ||
    !isRaidPrerequisitesMet(context.G, card, context.playerId)
  ) {
    return false;
  }

  const field = getPlayerField(context.G, context.playerId);
  const hasLegalTarget = hasRaidTargets(field, card, {
    G: context.G,
    playerId: context.playerId,
  }).some((target) => {
    if (!context.raidAdmission) return true;
    const targetZone = field.energyLine.some(
      (candidate) => candidate.gameCardId === target.gameCardId,
    )
      ? 'energyLine'
      : 'frontLine';
    return context.raidAdmission(card, targetZone);
  });
  if (!hasLegalTarget) {
    logMatchFail(card, 'canRaid (no legal Raid target)');
  }
  return hasLegalTarget;
}

export function checkReturnBaseToHand(
  card: CardInstance,
  r: CardRestrictions,
  context: { G?: GameState; sourceCardId?: string },
): boolean {
  if (r.returnBaseToHand && context.G && context.sourceCardId) {
    const sourceCard = findCardById(context.G, context.sourceCardId);
    if (!sourceCard?.isRaided && !sourceCard?.raidedCard) {
      logMatchFail(card, `returnBaseToHand (source card ${context.sourceCardId} is not raided)`);
      return false;
    }
    const raidedCardId = sourceCard.raidedCard;
    if (getGameCardId(card) !== raidedCardId) {
      logMatchFail(
        card,
        `returnBaseToHand (card ${getGameCardId(card)} is not the raided base ${raidedCardId})`,
      );
      return false;
    }
  }
  return true;
}

export function checkRaidSource(
  card: CardInstance,
  r: CardRestrictions,
  sourceCardId?: string,
  G?: GameState,
  playerId?: string,
): boolean {
  if (r.matchesRaidSource && G && sourceCardId) {
    const sourceCard = findCardById(G, sourceCardId);
    if (!sourceCard) {
      logMatchFail(card, `raidSource (source card not found)`);
      return false;
    }
    if (canUseTriggerRaidTargetReplacement(card, sourceCard, G, playerId)) {
      return true;
    }
    if (
      !isRaidTargetMatch(sourceCard, card, {
        G,
        playerId,
        effectiveName: (candidate) => getEffectiveCardName(G, candidate, playerId),
      })
    ) {
      logMatchFail(card, `raidSource (not a valid raid target for ${resolveCardDefinition(sourceCard).name})`);
      return false;
    }
  }
  return true;
}

export function canUseTriggerRaidTargetReplacement(
  card: CardInstance,
  raidSource: CardInstance,
  G?: GameState,
  playerId?: string,
): boolean {
  if (!isUnraidedBaseTarget(card)) return false;
  if (G?.activeResolution?.ability?.timing !== 'onTrigger') return false;

  return hasGrantedRaidTargetAbility(card, raidSource, {
    G,
    playerId,
    timing: 'onTrigger',
    effectiveName: (candidate) => getEffectiveCardName(G, candidate, playerId),
  });
}

export function isUnraidedBaseTarget(card: CardInstance): boolean {
  return (
    !card.isRaided &&
    (resolveCardDefinition(card).raidTargets?.length ?? 0) === 0 &&
    (resolveCardDefinition(card).raidTargetRestrictions?.length ?? 0) === 0
  );
}
