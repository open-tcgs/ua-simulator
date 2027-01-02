import type { CardInstance, CardRestrictions, GameState } from '@core-types';
import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { getRuleCardNames, matchesName } from '../../utils/card-utils';
import {
  getActiveCardNameReplacement,
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from './getEffectiveCardName';

type NamePattern = NonNullable<CardRestrictions['name']>;

function patternsOf(name: CardRestrictions['name']): NamePattern[] {
  if (name === undefined) return [];
  return Array.isArray(name) ? name : [name];
}

function literalNames(restrictions: CardRestrictions | undefined): string[] | undefined {
  if (!restrictions) return undefined;
  const patterns = patternsOf(restrictions.name);
  if (!patterns.length || patterns.some((pattern) => typeof pattern !== 'string')) return undefined;
  return [...new Set(patterns as string[])];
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
    return listed.filter((listedName) =>
      cards.some((card) =>
        matchesName(resolveCardDefinition(card), listedName, {
          effectiveName: getEffectiveCardName(G, card, playerId),
          additionalNames: getActiveConditionalAliasNames(G, card, playerId),
        }),
      ),
    ).length;
  }
  return new Set(cards.flatMap((card) => cardNames(G, card, playerId))).size;
}
