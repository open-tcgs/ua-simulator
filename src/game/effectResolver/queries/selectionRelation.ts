import type { CardInstance, GameState } from '@core-types';
import { getRuleCardNames } from '../../utils/card-utils';
import { getPower } from './getPower';
import { findCardById } from './findCardById';
import { getActiveCardNameReplacement, getEffectiveCardName } from './getEffectiveCardName';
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
 * Card names used for "same card name" checks. Lookup aliases count, and a card
 * with `treatedAsNames` uses those rule names. A live name replacement replaces
 * the printed name and its aliases, so only the replacement name counts.
 */
function getComparableCardNames(G: GameState, card: CardInstance, playerId?: string): string[] {
  // A live name replacement replaces the card's names entirely, including aliases,
  // even when the replacement name equals the printed name.
  const replacementName = getActiveCardNameReplacement(G, card, playerId);
  if (replacementName !== undefined) return [replacementName];
  const effectiveName = getEffectiveCardName(G, card, playerId);
  if (card.treatedAsNames) return [...getRuleCardNames(card, effectiveName)];
  return [effectiveName, ...(card.aliases ?? [])];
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
