import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import type { NamePattern as SharedNamePattern } from '../../../types/rules/restrictions/shared';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { getRuleCardNames } from '../../utils/card-utils';
import {
  getActiveCardNameReplacement,
  getActiveConditionalAliasNames,
} from './getEffectiveCardName';

type NamePattern = NonNullable<CardRestrictions['name']>;

function patternsOf(name: CardRestrictions['name']): NamePattern[] {
  if (name === undefined) return [];
  return Array.isArray(name) ? name : [name];
}

function literalNames(restrictions: CardRestrictions | undefined): string[] | undefined {
  if (!restrictions) return undefined;
  const patterns = patternsOf(restrictions.name).flat();
  const literals = patterns.map(literalValue);
  if (!literals.length || literals.some((value) => value === undefined)) return undefined;
  return [...new Set(literals as string[])];
}

/** A string and an exact-name object name the same literal; regex patterns are not literal. */
function literalValue(pattern: SharedNamePattern): string | undefined {
  if (typeof pattern === 'string') return pattern;
  return pattern.type === 'exact' ? pattern.value : undefined;
}

function cardNames(G: GameState, card: CardInstance, playerId: string): string[] {
  const replacement = getActiveCardNameReplacement(G, card, playerId);
  if (replacement !== undefined) return [replacement];
  const definition = resolveCardDefinition(card);
  return [
    ...new Set([
      ...getRuleCardNames(definition),
      ...(definition.aliases ?? []),
      ...getActiveConditionalAliasNames(G, card, playerId),
    ]),
  ];
}

/**
 * Counts distinct card names among matching field cards for \`distinctNames\`.
 *
 * When the restrictions list literal names (for example <Sakata Gintoki>,
 * <Shimura Shinpachi> and <Sadaharu>), the count is how many of those listed
 * names at least one matching card has, so duplicates count once and a card
 * with a conditional alias contributes each listed name it has. Otherwise the
 * count is the number of distinct rule names across the matching cards.
 */
export function countDistinctCardNames(
  G: GameState,
  cards: CardInstance[],
  restrictions: CardRestrictions | undefined,
  playerId: string,
): number {
  const listed = literalNames(restrictions);
  if (listed) {
    const namesByCard = cards.map((card) => new Set(cardNames(G, card, playerId)));
    return listed.filter((listedName) => namesByCard.some((names) => names.has(listedName))).length;
  }
  return new Set(cards.flatMap((card) => cardNames(G, card, playerId))).size;
}
