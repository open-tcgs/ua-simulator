import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { getRuleCardNames } from '../../utils/card-utils';
import { getPower } from './getPower';
import { findCardById } from './findCardById';
import {
  getActiveCardNameReplacement,
  getActiveConditionalAliasNames,
} from './getEffectiveCardName';
import type { ActionWithField } from './actionLike';

type SelectionRelation = NonNullable<ActionWithField<'selectionRelation'>['selectionRelation']>;
type SharedAttributeSelectionRelation = Extract<SelectionRelation, { type: 'sharedAttribute' }>;

function isSharedAttributeSelectionRelation(
  relation: SelectionRelation | undefined,
): relation is SharedAttributeSelectionRelation {
  return typeof relation === 'object' && relation?.type === 'sharedAttribute';
}

export function matchesSelectionRelation(
  G: GameState,
  relation: SelectionRelation | undefined,
  targetIds: string[],
  turnPlayerId?: string,
): boolean {
  if (!isSharedAttributeSelectionRelation(relation)) return true;
  if (new Set(targetIds).size !== targetIds.length) return false;

  const cards = targetIds.map((targetId) => findCardById(G, targetId));
  if (cards.some((card) => !card)) return false;

  if (relation.attribute === 'name') {
    return cardsShareAnyName(
      G,
      cards.filter((card): card is CardInstance => !!card),
      turnPlayerId,
    );
  }

  return cards.every((card, index, selectedCards) => {
    if (index === 0) return true;
    return (
      getSelectionRelationValue(G, card!, relation, turnPlayerId) ===
      getSelectionRelationValue(G, selectedCards[0]!, relation, turnPlayerId)
    );
  });
}

export function targetMatchesSelectionRelation(
  G: GameState,
  relation: SelectionRelation | undefined,
  existingTargetIds: string[] | undefined,
  candidate: CardInstance,
  turnPlayerId?: string,
): boolean {
  if (!isSharedAttributeSelectionRelation(relation)) return true;
  return matchesSelectionRelation(
    G,
    relation,
    [...(existingTargetIds ?? []), candidate.gameCardId],
    turnPlayerId,
  );
}

function getSelectionRelationValue(
  G: GameState,
  card: CardInstance,
  relation: SharedAttributeSelectionRelation,
  turnPlayerId?: string,
): number {
  if (relation.attribute === 'currentBp') {
    return getPower(card, G, undefined, turnPlayerId);
  }
  throw new Error(`Unsupported selection relation attribute: ${relation.attribute}`);
}

/**
 * Card names used for "same card name" checks. An active live name replacement
 * replaces all other names (even when it equals the printed name). Otherwise a
 * card counts as its `treatedAsNames` (or its printed name when unset) plus
 * its plain lookup `aliases`, since aliases
 * are additional card names the card is treated as.
 */
function getComparableCardNames(
  G: GameState,
  card: CardInstance,
  playerId?: string,
): readonly string[] {
  const replacementName = getActiveCardNameReplacement(G, card, playerId);
  if (replacementName !== undefined) return [replacementName];
  const definition = resolveCardDefinition(card);
  return [
    ...new Set([
      ...getRuleCardNames(definition),
      ...(definition.aliases ?? []),
      ...getActiveConditionalAliasNames(G, card, playerId),
    ]),
  ];
}

function cardsShareName(
  G: GameState,
  first: CardInstance,
  second: CardInstance,
  playerId?: string,
): boolean {
  const secondNames = new Set(getComparableCardNames(G, second, playerId));
  return getComparableCardNames(G, first, playerId).some((name) => secondNames.has(name));
}

/** Every selected card must share at least one card name with the first selection. */
function cardsShareAnyName(G: GameState, cards: CardInstance[], playerId?: string): boolean {
  const [first, ...rest] = cards;
  if (!first) return true;
  return rest.every((card) => cardsShareName(G, first, card, playerId));
}
