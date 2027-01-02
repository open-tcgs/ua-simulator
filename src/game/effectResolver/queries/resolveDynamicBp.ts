import { optionalCardDefinition, resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { GameState, CardInstance, CardRestrictions, Field } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { getOpponentField } from './getOpponentField';
import { checkCardMatch } from './checkCardMatch';
import { findCardById } from './findCardById';
import { getZoneCards } from './getZoneCards';
import { getPower } from './getPower';
import {
  resolveAggregateCountSource,
  resolveAggregateCountSourceCards,
} from './resolveAggregateCountSources';
import { countDistinctCardNames } from './countDistinctCardNames';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { resolveSelectedCardAggregateCount } from './resolveSelectedCardAggregateCount';
import { getDepartedCardRequiredEnergy } from './getLastKnownFieldRequiredEnergy';
import { resolveDynamicCount } from './resolveDynamicCount';

type DynamicBpConfig = NonNullable<CardRestrictions['dynamicBpMax']>;
type SingleSourceDynamicBpConfig = Extract<DynamicBpConfig, { perCount: number }>;
type MultiSourceDynamicBpConfig = Extract<DynamicBpConfig, { sources: unknown[] }>;
type AggregateDynamicBpSource =
  | SingleSourceDynamicBpConfig
  | MultiSourceDynamicBpConfig['sources'][number];
type ZoneAggregateDynamicBpSource = Extract<AggregateDynamicBpSource, { source: 'zoneAggregate' }>;
type SavedResultZoneAggregateDynamicBpSource = Extract<
  AggregateDynamicBpSource,
  { source: 'savedResultZoneAggregate' }
>;
type SavedResultBpSumDynamicBpSource = Extract<DynamicBpConfig, { source: 'savedResultBpSum' }>;
type AggregateCountDynamicBpSource = Extract<
  AggregateDynamicBpSource,
  { source: 'fieldCount' | 'underCardAggregate' }
>;

/**
 * Resolves a dynamic BP maximum value based on the game state.
 * @param G The current game state.
 * @param playerId The current player's ID.
 * @param config The scaling configuration (base value + value per card in source zone).
 * @param sourceCardId The ID of the card originating the effect (for excludeSource).
 * @returns The computed BP maximum threshold.
 */
export function resolveDynamicBp(
  G: GameState,
  playerId: string,
  config: DynamicBpConfig,
  sourceCardId?: string,
): number {
  const singleCardValue = resolveSingleCardDynamicBp(G, playerId, config, sourceCardId);
  if (singleCardValue !== undefined) {
    return singleCardValue;
  }

  if ('sources' in config) {
    return resolveMultiSourceDynamicBp(G, playerId, config, sourceCardId);
  }

  const aggregateConfig = config as SingleSourceDynamicBpConfig;
  const field = getDynamicBpSourceField(G, playerId, aggregateConfig);
  const count = resolveSourceCount(G, field, playerId, aggregateConfig, sourceCardId);

  return aggregateConfig.baseValue + count * aggregateConfig.perCount;
}

function resolveMultiSourceDynamicBp(
  G: GameState,
  playerId: string,
  config: MultiSourceDynamicBpConfig,
  sourceCardId?: string,
): number {
  return config.sources.reduce((total, sourceConfig) => {
    const field = getDynamicBpSourceField(G, playerId, sourceConfig);
    const count = resolveSourceCount(G, field, playerId, sourceConfig, sourceCardId);
    return total + count * sourceConfig.perCount;
  }, config.baseValue);
}

function getDynamicBpSourceField(
  G: GameState,
  playerId: string,
  config: AggregateDynamicBpSource,
): Field {
  const targetField =
    'targetField' in config
      ? config.targetField
      : 'restrictions' in config && config.restrictions && 'targetField' in config.restrictions
        ? config.restrictions?.targetField
        : undefined;
  return targetField === 'opponent' ? getOpponentField(G, playerId) : getPlayerField(G, playerId);
}

function resolveSingleCardDynamicBp(
  G: GameState,
  playerId: string,
  config: DynamicBpConfig,
  sourceCardId?: string,
): number | undefined {
  if (!('source' in config)) return undefined;
  switch (config.source) {
    case 'dynamicCount':
      return resolveDynamicCount(G, playerId, config.count, sourceCardId);
    case 'savedBpReference':
      return resolveSavedReferenceBp(G, config);
    case 'sourceCurrentBp':
      return resolveSourceCurrentBp(G, playerId, config, sourceCardId);
    case 'savedResultBpSum':
      return resolveSavedResultBpSum(G, config);
    case 'lastMovedCard':
      return resolveLastMovedCardBp(G, config);
    default:
      return undefined;
  }
}

function resolveSavedResultBpSum(G: GameState, config: SavedResultBpSumDynamicBpSource): number {
  const ids = getSavedActionResult(G, config.resultKey);
  const snapshots = G.activeResolution?.savedActionResultBps?.[config.resultKey];
  if (!snapshots) return 0;
  return [...new Set(ids)].reduce((sum, cardId) => sum + (snapshots[cardId] ?? 0), 0);
}

function resolveSavedReferenceBp(
  G: GameState,
  config: Extract<DynamicBpConfig, { source: 'savedBpReference' }>,
): number {
  const reference = G.activeResolution?.savedBpReferences?.[config.resultKey];
  return (reference?.resolvedBp ?? 0) * (config.multiplier ?? 1);
}

function resolveSourceCurrentBp(
  G: GameState,
  playerId: string,
  config: Extract<DynamicBpConfig, { source: 'sourceCurrentBp' }>,
  sourceCardId?: string,
): number {
  const card = sourceCardId ? findCardById(G, sourceCardId) : undefined;
  return card ? getPower(card, G, playerId) * (config.multiplier ?? 1) + (config.offset ?? 0) : 0;
}

function resolveLastMovedRequiredEnergy(G: GameState): number {
  if (G.activeResolution?.lastMovedCardCurrentRequiredEnergy !== undefined) {
    return G.activeResolution.lastMovedCardCurrentRequiredEnergy;
  }
  const cardId = G.activeResolution?.lastMovedCardId;
  if (!cardId) return 0;
  const lki = getDepartedCardRequiredEnergy(G, cardId);
  if (lki !== undefined) return lki;
  const card = findCardById(G, cardId);
  return optionalCardDefinition(card)?.requiredEnergy ?? 0;
}

function resolveLastMovedAttributeValue(
  G: GameState,
  attribute: Extract<DynamicBpConfig, { source: 'lastMovedCard' }>['attribute'],
): number {
  if (attribute === 'currentBp') {
    return G.activeResolution?.lastMovedCardCurrentBp ?? 0;
  }
  if (attribute === 'requiredEnergy') {
    return resolveLastMovedRequiredEnergy(G);
  }
  const cardId = G.activeResolution?.lastMovedCardId;
  if (!cardId) return 0;
  const card = findCardById(G, cardId);
  return (card ? resolveCardDefinition(card) : undefined)?.[attribute] ?? 0;
}

function resolveLastMovedCardBp(
  G: GameState,
  config: Extract<DynamicBpConfig, { source: 'lastMovedCard' }>,
): number {
  const value = resolveLastMovedAttributeValue(G, config.attribute);
  return value * (config.multiplier ?? 1);
}

function isDistinctNameFieldCount(
  config: AggregateDynamicBpSource,
): config is Extract<AggregateCountDynamicBpSource, { source: 'fieldCount' }> {
  return (
    config.source === 'fieldCount' &&
    'distinctNames' in config &&
    config.distinctNames === true &&
    isAggregateCountDynamicBpSource(config)
  );
}

function resolveAggregateSourceCount(
  G: GameState,
  playerId: string,
  config: AggregateDynamicBpSource,
  sourceCardId?: string,
): number | undefined {
  if (!isAggregateCountDynamicBpSource(config)) return undefined;
  if (isDistinctNameFieldCount(config)) {
    const cards = resolveAggregateCountSourceCards(G, playerId, config, sourceCardId);
    return countDistinctCardNames(
      G,
      cards,
      config.restrictions as CardRestrictions | undefined,
      playerId,
    );
  }
  return resolveAggregateCountSource(G, playerId, config, sourceCardId);
}

function resolveSourceCount(
  G: GameState,
  field: Field,
  playerId: string,
  config: AggregateDynamicBpSource,
  sourceCardId?: string,
): number {
  const aggregateCount = resolveAggregateSourceCount(G, playerId, config, sourceCardId);
  if (aggregateCount !== undefined) return aggregateCount;

  const staticSourceCount = resolveStaticSourceCount(field, config.source);
  if (staticSourceCount !== undefined) return staticSourceCount;

  switch (config.source) {
    case 'highestFieldBp':
      return resolveHighestBp(G, field, playerId, config, sourceCardId);
    case 'fieldCount':
      return resolveFieldCount(G, field, playerId, config, sourceCardId);
    case 'zoneAggregate':
      return resolveZoneAggregate(G, playerId, config, sourceCardId);
    case 'savedResultZoneAggregate':
      return resolveSavedResultZoneAggregate(G, playerId, config, sourceCardId);
    case 'lastActionResultCount':
      return G.activeResolution?.lastActionResultCount || 0;
    default:
      return 0;
  }
}

function resolveSavedResultZoneAggregate(
  G: GameState,
  playerId: string,
  config: SavedResultZoneAggregateDynamicBpSource,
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

function isAggregateCountDynamicBpSource(
  config: AggregateDynamicBpSource,
): config is AggregateCountDynamicBpSource {
  return (
    config.source === 'underCardAggregate' ||
    (config.source === 'fieldCount' && ('targetField' in config || 'zones' in config))
  );
}

function resolveStaticSourceCount(
  field: Field,
  source: AggregateDynamicBpSource['source'],
): number | undefined {
  if (source === 'removalCount') return field.removal.length;
  if (source === 'sidelineCount') return field.sidelined.length;
  if (source === 'energyCount') return field.energyLine.length;
  if (source === 'handCount') return field.hand.length;
  return undefined;
}

function getAggregateFields(
  G: GameState,
  playerId: string,
  targetField: ZoneAggregateDynamicBpSource['targetField'],
): Field[] {
  if (targetField === 'opponent') return [getOpponentField(G, playerId)];
  if (targetField === 'any') return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  return [getPlayerField(G, playerId)];
}

function getAggregateZoneCards(
  field: Field,
  zone: ZoneAggregateDynamicBpSource['zone'],
): CardInstance[] {
  if (zone === 'field') return [...field.frontLine, ...field.energyLine];
  return getZoneCards(field, zone);
}

function getDistinctValue(
  card: CardInstance,
  attribute: NonNullable<ZoneAggregateDynamicBpSource['distinctBy']>,
): string | number | null {
  const value = resolveCardDefinition(card)[attribute];
  if (value === undefined) return null;
  return value;
}

function resolveZoneAggregate(
  G: GameState,
  playerId: string,
  config: ZoneAggregateDynamicBpSource,
  sourceCardId?: string,
): number {
  const cards = getAggregateFields(G, playerId, config.targetField).flatMap((aggregateField) =>
    getAggregateZoneCards(aggregateField, config.zone),
  );
  const matchingCards = config.restrictions
    ? cards.filter((card) =>
        checkCardMatch(card, config.restrictions!, { G, playerId, sourceCardId }),
      )
    : cards;

  if (config.mode === 'distinct') {
    const distinctBy = config.distinctBy ?? 'cardNumber';
    return new Set(matchingCards.map((card) => getDistinctValue(card, distinctBy))).size;
  }

  return matchingCards.length;
}

function resolveHighestBp(
  G: GameState,
  field: Field,
  playerId: string,
  config: AggregateDynamicBpSource,
  sourceCardId?: string,
): number {
  const allFieldCards = [...field.frontLine, ...field.energyLine].filter(Boolean) as CardInstance[];
  const restrictions = 'restrictions' in config ? config.restrictions : undefined;
  const candidates = restrictions
    ? allFieldCards.filter((card) =>
        checkCardMatch(card, restrictions, { G, playerId, sourceCardId }),
      )
    : allFieldCards;

  return candidates.reduce(
    (max, card) => (resolveCardDefinition(card).type === 'character' ? Math.max(max, getPower(card, G, playerId)) : max),
    0,
  );
}

function resolveFieldCount(
  G: GameState,
  field: Field,
  playerId: string,
  config: AggregateDynamicBpSource,
  sourceCardId?: string,
): number {
  const allFieldCards = [...field.frontLine, ...field.energyLine].filter(Boolean) as CardInstance[];
  const restrictions = 'restrictions' in config ? config.restrictions : undefined;
  const matching = restrictions
    ? allFieldCards.filter((card) =>
        checkCardMatch(card, restrictions, { G, playerId, sourceCardId }),
      )
    : allFieldCards;
  if ('distinctNames' in config && config.distinctNames) {
    return countDistinctCardNames(G, matching, restrictions, playerId);
  }
  return matching.length;
}
