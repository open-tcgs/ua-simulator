import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { withScopedPlayedTypes } from './withScopedPlayedTypes';
import { getVirtualZoneCountBonus } from './virtualZoneCountBonus';
import { CardInstance, GameState, DynamicCount, Field } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { checkCardMatch } from './checkCardMatch';
import { findCardById } from './findCardById';
import { getOpponentField } from './getOpponentField';
import { getZoneCards } from './getZoneCards';
import { compare } from '../compare';
import { underCardVisibilityMatches } from './underCardVisibility';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { resolveSelectedCardAggregateCount } from './resolveSelectedCardAggregateCount';
import { getCountContribution } from './countContribution';
import type { PlayedCardHistoryCount } from '../../../types/abilities/counts/playedCardHistory';
import { countSavedActionResult } from './countSavedActionResult';
import { findCardContainer } from './findCardContainer';
import { getEffectiveMergedKeywordValue } from './cardKeywords';
import type { CardRestrictions } from '../../../types/rules/restrictions/schema';
import { getCardsDrawnThisTurn } from './getCardsDrawnThisTurn';
import { getActiveApCount } from '../../atoms/ap';
import { collectPrintedTriggerTypes } from './collectPrintedTriggerTypes';
import type { ZoneAggregateAttribute } from '../../../types/primitives/zoneAggregate';
import { getSourceLineMovesThisTurn } from './getSourceLineMovesThisTurn';

function matchesHistoryEventCard(
  G: GameState,
  event: GameState['turnHistory']['events'][number],
  restrictions: CardRestrictions,
  playerId: string,
  sourceCardId?: string,
): boolean {
  if (!('cardId' in event)) return true;

  let liveRestrictions = restrictions;
  if (
    event.type === 'playedCard' &&
    event.isRaid !== undefined &&
    restrictions.isRaided !== undefined
  ) {
    const { isRaided, ...remaining } = restrictions;
    if (event.isRaid !== isRaided) return false;
    if (Object.keys(remaining).length === 0) return true;
    liveRestrictions = remaining;
  }

  const card = findCardById(G, event.cardId as string);
  if (!card) return false;
  const context = { G, playerId, sourceCardId, skipProtectionCheck: true };
  if (event.type !== 'playedCard') return matchesRestrictions(card, liveRestrictions, context);
  const playedTypes = withScopedPlayedTypes(
    G,
    event,
    card,
    [event.cardType, ...(event.playedAsTypes ?? [])],
    liveRestrictions,
    sourceCardId,
    playerId,
  );
  return matchesRestrictions(card, liveRestrictions, {
    ...context,
    playedTypes,
    skipEffectiveType: true,
  });
}

/**
 * Resolves a dynamic count value based on the game state.
 * @param G The current game state.
 * @param playerId The current player's ID.
 * @param config The scaling configuration (base value + value per card in source zone).
 * @returns The computed count.
 */
function resolveHistoryCheck(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'historyCheck' }>,
  sourceCardId?: string,
): number {
  const targetPlayerId =
    config.historyPlayer === 'opponent'
      ? playerId === '0'
        ? '1'
        : '0'
      : config.historyPlayer === 'any'
        ? undefined
        : playerId;

  const historyType = config.historyType || 'playedCard';

  return G.turnHistory.events.filter((e) => {
    if (e.type !== historyType) return false;
    if (targetPlayerId !== undefined && e.playerId !== targetPlayerId) return false;

    return (
      !config.restrictions ||
      matchesHistoryEventCard(G, e, config.restrictions, playerId, sourceCardId)
    );
  }).length;
}

function resolveFieldCount(
  G: GameState,
  playerId: string,
  field: Field,
  config: Extract<DynamicCount, { source: 'fieldCount' }>,
  sourceCardId?: string,
): number {
  const zones = config.restrictions?.zones;
  const allFieldCards = zones
    ? [...new Set(zones)].flatMap((zone) => getZoneCards(field, zone))
    : [...field.frontLine, ...field.energyLine];
  const matchingCards = config.restrictions
    ? allFieldCards.filter((card) =>
        checkCardMatch(card, config.restrictions!, { G, playerId, sourceCardId }),
      )
    : allFieldCards;
  return (
    matchingCards.length +
    getCountContribution(G, playerId, sourceCardId, matchingCards, config.restrictions)
  );
}

function matchesPlayedType(
  G: GameState,
  event: Extract<GameState['turnHistory']['events'][number], { type: 'playedCard' }>,
  type: PlayedCardHistoryCount['cardType'],
  sourceCardId?: string,
): boolean {
  if (event.cardType === type || event.playedAsTypes?.includes(type)) return true;
  if (!sourceCardId) return false;
  return withScopedPlayedTypes(
    G,
    event,
    findCardById(G, event.cardId),
    [],
    { type },
    sourceCardId,
    event.playerId,
  ).includes(type);
}

function resolvePlayedCardHistoryCount(
  G: GameState,
  playerId: string,
  config: PlayedCardHistoryCount,
  sourceCardId?: string,
): number {
  const { events } = G.turnHistory;
  let excludedCardId = config.excludeSourcePlay ? sourceCardId : undefined;
  let count = 0;

  for (let index = events.length - 1; index >= 0; index--) {
    const event = events[index];
    if (event.type !== 'playedCard' || event.playerId !== playerId) continue;
    if (event.cardId === excludedCardId) {
      excludedCardId = undefined;
      continue;
    }
    if (matchesPlayedType(G, event, config.cardType, sourceCardId)) count++;
  }
  return count;
}

function resolveHighestFieldBp(
  G: GameState,
  playerId: string,
  field: Field,
  config: Extract<DynamicCount, { source: 'highestFieldBp' }>,
  sourceCardId?: string,
): number {
  const allFieldCards = [...field.frontLine, ...field.energyLine];
  const eligibleCards = config.restrictions
    ? allFieldCards.filter((card) =>
        checkCardMatch(card, config.restrictions!, { G, playerId, sourceCardId }),
      )
    : allFieldCards;
  return Math.max(0, ...eligibleCards.map((c) => resolveCardDefinition(c).power || 0));
}

function getCountedAttachments(
  G: GameState,
  id: string | undefined,
  property?: 'triggeringCardPreviousState',
) {
  if (!id) return [];
  if (!property) return findCardById(G, id)?.cardsUnder ?? [];
  const context = G.activeResolution?.context;
  return id === context?.triggeringCardId
    ? (context.triggeringCardPreviousState?.cardsUnder ?? [])
    : [];
}

function resolveCardsUnderCount(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'cardsUnderCount' }>,
  sourceCardId?: string,
): number {
  const resolvedSourceCardId = sourceCardId ?? G.activeResolution?.sourceCardId;
  const cardsUnder = getCountedAttachments(G, resolvedSourceCardId, config.checkProperty);
  if (!config.restrictions) return cardsUnder.length;

  const { visibility, ...restrictions } = config.restrictions;
  return cardsUnder.filter(
    (card) =>
      underCardVisibilityMatches(card, visibility) &&
      checkCardMatch(card, restrictions, {
        G,
        playerId,
        sourceCardId: resolvedSourceCardId,
      }),
  ).length;
}

function resolveFieldDynamicCount(field: Field, source: string): number | undefined {
  if (source === 'apCount') return getActiveApCount(field);
  if (source === 'removalCount') return field.removal.length;
  if (source === 'sidelineCount') return field.sidelined.length;
  if (source === 'energyCount') return field.energyLine.length;
  if (source === 'handCount') return field.hand.length;
  return undefined;
}

function resolveRelativeField(
  G: GameState,
  playerId: string,
  relativePlayer: 'self' | 'opponent',
): Field {
  return relativePlayer === 'opponent'
    ? getOpponentField(G, playerId)
    : getPlayerField(G, playerId);
}

function resolveHandCountDifference(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'handCountDifference' }>,
): number {
  const fromField = resolveRelativeField(G, playerId, config.from ?? 'opponent');
  const toField = resolveRelativeField(G, playerId, config.to ?? 'self');
  return Math.max(0, fromField.hand.length - toField.hand.length);
}

function getAggregateFields(
  G: GameState,
  playerId: string,
  targetField: Extract<DynamicCount, { source: 'zoneAggregate' }>['targetField'],
): Field[] {
  if (targetField === 'opponent') return [getOpponentField(G, playerId)];
  if (targetField === 'any') return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  return [getPlayerField(G, playerId)];
}

function getAggregateZoneCards(
  field: Field,
  zone: Extract<DynamicCount, { source: 'zoneAggregate' }>['zone'],
): CardInstance[] {
  if (zone === 'field') return [...field.frontLine, ...field.energyLine];
  return getZoneCards(field, zone);
}

function getDistinctValue(
  card: CardInstance,
  attribute: ZoneAggregateAttribute,
): string | number | null {
  const value = resolveCardDefinition(card)[attribute];
  if (value === undefined) return null;
  return value;
}

function resolveZoneAggregate(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'zoneAggregate' }>,
  sourceCardId?: string,
): number {
  const cards = getAggregateFields(G, playerId, config.targetField).flatMap((field) =>
    getAggregateZoneCards(field, config.zone),
  );
  const context = {
    G,
    playerId,
    sourceCardId,
    skipProtectionCheck: true,
  };
  const matchingCards = config.restrictions
    ? cards.filter((card) => matchesRestrictions(card, config.restrictions, context))
    : cards;

  if (config.mode === 'distinct') {
    const distinctBy = config.distinctBy ?? 'cardNumber';
    if (distinctBy === 'triggerType') return collectPrintedTriggerTypes(matchingCards).size;
    return new Set(matchingCards.map((card) => getDistinctValue(card, distinctBy))).size;
  }

  return (
    matchingCards.length +
    getCountContribution(G, playerId, sourceCardId, matchingCards, config.restrictions) +
    (config.targetField !== 'opponent'
      ? getVirtualZoneCountBonus(G, playerId, config.zone, config.restrictions)
      : 0)
  );
}

function resolveSavedResultZoneAggregate(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'savedResultZoneAggregate' }>,
  sourceCardId?: string,
): number {
  return resolveSelectedCardAggregateCount(
    G,
    playerId,
    {
      selectedSources: [
        {
          source: 'selectedCards',
          cardIds: getSavedActionResult(G, config.resultKey),
          restrictions: config.restrictions,
        },
      ],
      aggregateSources: [
        {
          source: 'fieldCount',
          targetField: config.targetField ?? 'self',
          zones: config.zones,
          restrictions: config.restrictions,
        },
      ],
      mode: config.mode,
      distinctBy: config.distinctBy,
    },
    sourceCardId,
  );
}

export function resolveDynamicCount(
  G: GameState,
  playerId: string,
  config: DynamicCount,
  sourceCardId?: string,
): number {
  const field = getPlayerField(G, playerId);
  const count = resolveRawDynamicCount(G, playerId, field, config, sourceCardId);

  if (!passesCountThreshold(count, config)) {
    return 0;
  }

  const scaledCount = config.groupSize ? Math.floor(count / config.groupSize) : count;
  return config.baseValue + scaledCount * config.perCount;
}

function passesCountThreshold(count: number, config: DynamicCount): boolean {
  if (!config.countThreshold) return true;
  return compare(count, config.countThreshold.operator, config.countThreshold.value);
}

function resolveRawDynamicCount(
  G: GameState,
  playerId: string,
  field: Field,
  config: DynamicCount,
  sourceCardId?: string,
): number {
  const fieldCount = resolveFieldDynamicCount(field, config.source);
  if (fieldCount !== undefined) return fieldCount;

  if (config.source === 'fieldCount')
    return resolveFieldCount(G, playerId, field, config, sourceCardId);
  if (config.source === 'handCountDifference')
    return resolveHandCountDifference(G, playerId, config);
  if (config.source === 'savedResultCount')
    return countSavedActionResult(G, playerId, config.resultKey, config.restrictions, sourceCardId);
  if (config.source === 'savedResultKeywordValue')
    return resolveSavedResultKeywordValue(G, playerId, config);

  if (config.source === 'savedResultPrintedStat') return resolveSavedResultPrintedStat(G, config);
  if (config.source === 'cardsDrawnThisTurn')
    return getCardsDrawnThisTurn(G, playerId, config.targetField);
  if (config.source === 'sourceLineMovesThisTurn')
    return getSourceLineMovesThisTurn(G, playerId, sourceCardId);

  return resolveNonFieldDynamicCount(G, playerId, field, config, sourceCardId);
}

function resolveSavedResultPrintedStat(
  G: GameState,
  config: Extract<DynamicCount, { source: 'savedResultPrintedStat' }>,
): number {
  const ids = getSavedActionResult(G, config.resultKey);
  if (ids.length !== 1) return 0;
  const card = findCardById(G, ids[0]);
  const field = config.stat === 'basePower' ? 'power' : config.stat;
  return (card ? resolveCardDefinition(card) : undefined)?.[field] ?? 0;
}

function resolveSavedResultKeywordValue(
  G: GameState,
  playerId: string,
  config: Extract<DynamicCount, { source: 'savedResultKeywordValue' }>,
): number {
  const ids = getSavedActionResult(G, config.resultKey);
  if (!Array.isArray(ids) || ids.length !== 1) return 0;
  const [cardId] = ids;
  const location = findCardContainer(G, cardId);
  if (location?.zone !== 'frontLine' && location?.zone !== 'energyLine') return 0;
  const card = location.container.find((candidate) => candidate?.gameCardId === cardId);
  return card ? getEffectiveMergedKeywordValue(card, config.keyword, G, playerId) : 0;
}

function resolveNonFieldDynamicCount(
  G: GameState,
  playerId: string,
  field: Field,
  config: DynamicCount,
  sourceCardId?: string,
): number {
  switch (config.source) {
    case 'lastActionResultCount':
      return G.activeResolution?.lastActionResultCount || 0;
    case 'cardsUnderCount':
      return resolveCardsUnderCount(G, playerId, config, sourceCardId);
    case 'historyCheck':
      return resolveHistoryCheck(G, playerId, config, sourceCardId);
    case 'playedCardHistory':
      return resolvePlayedCardHistoryCount(G, playerId, config, sourceCardId);
    case 'highestFieldBp':
      return resolveHighestFieldBp(G, playerId, field, config, sourceCardId);
    case 'zoneAggregate':
      return resolveZoneAggregate(G, playerId, config, sourceCardId);
    case 'savedResultZoneAggregate':
      return resolveSavedResultZoneAggregate(G, playerId, config, sourceCardId);
    default:
      return 0;
  }
}
