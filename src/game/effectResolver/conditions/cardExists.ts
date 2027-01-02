import { getCardProperty, resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { CardInstance, GameState } from '@core-types';
import { collectDistinctAffinities, getRuleCardNames } from '@engine/utils/cards';
import { collectPrintedTriggerTypes } from '../queries/collectPrintedTriggerTypes';
import { getPlayerField } from '../queries/getPlayerField';
import { findCardById } from '../queries/findCardById';
import { getOpponentField } from '../queries/getOpponentField';
import { matchesCardExistsCondition } from '../queries/matchesCardExistsCondition';
import { getTurnPlayerId } from '../queries/getTurnPlayerId';
import { compare } from '../compare';
import { getCountContribution } from '../queries/countContribution';
import {
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from '../queries/getEffectiveCardName';
import { ConditionBranch, ConditionHandler } from './types';
import type { TriggerContext } from '../types';

type CardExistsCondition = ConditionBranch<'cardExists'>;
type SearchableZone =
  | 'frontLine'
  | 'energyLine'
  | 'hand'
  | 'deck'
  | 'life'
  | 'sidelined'
  | 'removal';

const DEFAULT_ZONES: SearchableZone[] = ['frontLine', 'energyLine'];

function getSearchZones(condition: CardExistsCondition): SearchableZone[] {
  const requestedZones = condition.restrictions?.zones?.filter(
    (zone): zone is SearchableZone =>
      zone === 'frontLine' ||
      zone === 'energyLine' ||
      zone === 'hand' ||
      zone === 'deck' ||
      zone === 'life' ||
      zone === 'sidelined' ||
      zone === 'removal',
  );

  return requestedZones?.length ? requestedZones : DEFAULT_ZONES;
}

function getMatchingFields(
  G: GameState,
  playerId: string,
  targetField?: CardExistsCondition['targetField'],
) {
  if (targetField === 'opponent') {
    return [getOpponentField(G, playerId)];
  }
  if (targetField === 'any') {
    return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  }
  return [getPlayerField(G, playerId)];
}

function getDistinctCount(G: GameState, matches: CardInstance[], condition: CardExistsCondition) {
  if (condition.distinctBy?.property === 'effectiveName') {
    const names = matches.flatMap((card) => [
      ...getRuleCardNames(resolveCardDefinition(card), getEffectiveCardName(G, card)),
      ...getActiveConditionalAliasNames(G, card),
    ]);
    return new Set(names).size;
  }
  if (condition.distinctBy?.property === 'triggerType') {
    return collectPrintedTriggerTypes(matches).size;
  }
  if (condition.distinctBy?.property === 'affinities') {
    return collectDistinctAffinities(
      matches.map((card) => resolveCardDefinition(card).affinities),
      condition.distinctBy.tokenContains,
    ).length;
  }

  const property = condition.restrictions?.uniqueProperty;
  if (!property) return undefined;

  return new Set(matches.map((card) => JSON.stringify(getCardProperty(card, property)))).size;
}

function filterCandidateSourceIdentity(
  cards: CardInstance[],
  condition: CardExistsCondition,
  sourceCardId: string,
): CardInstance[] {
  let candidateCards = cards;
  if (condition.excludeSource || condition.targetCardName === 'another') {
    candidateCards = candidateCards.filter((c) => c.gameCardId !== sourceCardId);
  }
  if (condition.isSource === true || condition.restrictions?.isSource === true) {
    candidateCards = candidateCards.filter((c) => c.gameCardId === sourceCardId);
  }
  return candidateCards;
}

function getCardsForCondition(
  G: GameState,
  condition: CardExistsCondition,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): CardInstance[] {
  if (condition.checkProperty === 'lastChosen') {
    const targetIds = context?.lastChosenConditionTargetIds ?? G.activeResolution?.targets ?? [];
    return targetIds.map((id) => findCardById(G, id)).filter(Boolean) as CardInstance[];
  }

  const zones = getSearchZones(condition);
  const fields = getMatchingFields(
    G,
    playerId,
    condition.targetField ?? condition.restrictions?.targetField,
  );
  const allCards = fields
    .flatMap((field) => zones.flatMap((zone) => field[zone] ?? []))
    .filter(Boolean) as CardInstance[];

  return filterCandidateSourceIdentity(allCards, condition, sourceCardId);
}

export const cardExistsHandler: ConditionHandler<CardExistsCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const allCards = getCardsForCondition(G, condition, sourceCardId, playerId, context);

  const turnPlayerId = getTurnPlayerId(G, context) ?? G.turnPlayerId;
  const matches = allCards.filter((card) =>
    matchesCardExistsCondition(card, condition, { G, playerId, sourceCardId, turnPlayerId }),
  );

  const expectedCount = condition.count;

  if (expectedCount !== undefined && condition.operator) {
    const distinctCount = getDistinctCount(G, matches, condition);
    if (distinctCount !== undefined) return compare(distinctCount, condition.operator, expectedCount);

    const contribution = getCountContribution(
      G,
      playerId,
      sourceCardId,
      matches,
      condition.restrictions,
    );
    return compare(matches.length + contribution, condition.operator, expectedCount);
  }
  return matches.length > 0;
};
