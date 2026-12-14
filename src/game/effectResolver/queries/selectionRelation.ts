import type { CardInstance, GameState } from '@core-types';
import { getPower } from './getPower';
import { findCardById } from './findCardById';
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
