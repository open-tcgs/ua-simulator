import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardCondition, CardInstance, GameState } from '@core-types';
import { matchesAffinity, matchesName } from '@engine/utils';
import { compare } from '../compare';
import { matchesRestrictions } from './matchesRestrictions';

import { currentRequirement } from './cardMatch/helpers/energyProfiles';
import { getGameCardId } from '../../selectors/cardRuntime';
import { getActiveConditionalAliasNames, getEffectiveCardName } from './getEffectiveCardName';

type CardExistsCondition = Extract<CardCondition, { type: 'cardExists' }>;

interface MatchCardExistsContext {
  G: GameState;
  playerId: string;
  sourceCardId: string;
  turnPlayerId?: string;
}

function matchesConditionSourceIdentity(
  card: CardInstance,
  condition: CardExistsCondition,
  sourceCardId: string,
): boolean {
  if (condition.excludeSource && sourceCardId && getGameCardId(card) === sourceCardId) {
    return false;
  }

  if (condition.isSource !== undefined) {
    const isSourceCard = Boolean(sourceCardId && getGameCardId(card) === sourceCardId);
    if (condition.isSource !== isSourceCard) {
      return false;
    }
  }

  return true;
}

export function matchesCardExistsCondition(
  card: CardInstance,
  condition: CardExistsCondition,
  context: MatchCardExistsContext,
): boolean {
  if (
    condition.targetCardName &&
    !matchesName(resolveCardDefinition(card), condition.targetCardName, {
      effectiveName: getEffectiveCardName(context.G, card, context.playerId),
      additionalNames: getActiveConditionalAliasNames(context.G, card, context.playerId),
    })
  ) {
    return false;
  }

  if (condition.targetAffinity && !matchesAffinity(resolveCardDefinition(card).affinities, condition.targetAffinity)) {
    return false;
  }

  if (!matchesConditionSourceIdentity(card, condition, context.sourceCardId)) {
    return false;
  }

  if (!matchesRequestedProperty(card, condition, context)) {
    return false;
  }

  return matchesRestrictions(card, condition.restrictions, {
    ...context,
    skipProtectionCheck: true,
  });
}

function matchesRequestedProperty(
  card: CardInstance,
  condition: CardExistsCondition,
  context: MatchCardExistsContext,
): boolean {
  if (condition.checkProperty === 'lastChosen') {
    return true;
  }

  // If count is specified without checkProperty, the operator applies to card count, not individual card properties
  if (condition.count !== undefined && !condition.checkProperty) {
    return true;
  }

  if (!condition.operator || condition.value === undefined) {
    return true;
  }

  return compare(
    getComparablePropertyValue(card, condition, context),
    condition.operator,
    Number(condition.value),
  );
}

function getComparablePropertyValue(
  card: CardInstance,
  condition: CardExistsCondition,
  context: MatchCardExistsContext,
): number {
  switch (condition.checkProperty) {
    case 'requiredEnergy':
      return resolveCardDefinition(card).requiredEnergy ?? 0;
    case 'effectiveRequiredEnergy':
      return currentRequirement(card, context.G, context.playerId);
    case 'power':
    case undefined:
      return resolveCardDefinition(card).power ?? 0;
    default:
      return resolveCardDefinition(card).power ?? 0;
  }
}
