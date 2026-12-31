import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import {
  AggregateCountSource,
  CardInstance,
  CardRestrictions,
  GameState,
  ZoneAggregateAttribute,
} from '@core-types';
import { findCardById } from './findCardById';
import { matchesRestrictions } from './matchesRestrictions';
import { resolveAggregateCountSourceCardsList } from './resolveAggregateCountSources';

export type SelectedCardCountSource = {
  source: 'selectedCards';
  cardIds: string[];
  restrictions?: CardRestrictions;
};

export type SelectedCardAggregateCountConfig = {
  selectedSources?: SelectedCardCountSource[];
  aggregateSources?: AggregateCountSource[];
  mode?: 'count' | 'distinct';
  distinctBy?: ZoneAggregateAttribute;
};

function resolveSelectedCards(
  G: GameState,
  playerId: string,
  source: SelectedCardCountSource,
  sourceCardId?: string,
): CardInstance[] {
  const restrictions = source.restrictions;
  return source.cardIds
    .map((cardId) => findCardById(G, cardId))
    .filter((card): card is CardInstance => {
      if (!card) return false;
      return restrictions
        ? matchesRestrictions(card, restrictions, { G, playerId, sourceCardId })
        : true;
    });
}

function getDistinctValue(
  card: CardInstance,
  attribute: ZoneAggregateAttribute,
): string | number | null {
  const value = resolveCardDefinition(card)[attribute];
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.join('|');
  if (typeof value === 'string' || typeof value === 'number') return value;
  return JSON.stringify(value);
}

function countDistinctCards(cards: CardInstance[], distinctBy: ZoneAggregateAttribute): number {
  const seen = new Set<string | number>();
  for (const card of cards) {
    const value = getDistinctValue(card, distinctBy);
    if (value !== null) {
      seen.add(value);
    }
  }
  return seen.size;
}

export function resolveSelectedCardAggregateCount(
  G: GameState,
  playerId: string,
  config: SelectedCardAggregateCountConfig,
  sourceCardId?: string,
): number {
  const selectedCards = (config.selectedSources ?? []).flatMap((source) =>
    resolveSelectedCards(G, playerId, source, sourceCardId),
  );
  const aggregateCards = resolveAggregateCountSourceCardsList(
    G,
    playerId,
    config.aggregateSources ?? [],
    sourceCardId,
  );
  const cards = [...selectedCards, ...aggregateCards];

  if (config.mode === 'distinct') {
    return countDistinctCards(cards, config.distinctBy ?? 'cardNumber');
  }

  return cards.length;
}
