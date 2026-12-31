import { getCardProperty, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type {
  CardInstance,
  GameState,
  MoveLookedCardsAction,
  PlayLookedCardsAction,
} from '@core-types';
import type {
  DeckSelectionPropertyValues,
  DeckSelectionRule,
} from '../../types/rules/deckSelection';
import { isWithinSelectionStatLimit } from './selectionStatSum';
import { getPower } from '../effectResolver/queries/getPower';
import { matchesRestrictions } from '../effectResolver/queries/matchesRestrictions';

/** The selection fields of looked-card actions (partial so defaults apply). */
type SelectableActionShape = Partial<
  Pick<
    MoveLookedCardsAction | PlayLookedCardsAction,
    'selectionMin' | 'selectionMax' | 'restrictions'
  >
> &
  Partial<Pick<MoveLookedCardsAction, 'selectionStatSumMax' | 'selectionSlots'>>;

export function getDeckSelectionRule(
  action: SelectableActionShape,
  candidateCount: number,
): DeckSelectionRule {
  const max =
    action.selectionMax === 'all' ? candidateCount : (action.selectionMax ?? candidateCount);
  const uniqueProperty = action.restrictions?.uniqueProperty;
  return {
    min: action.selectionMin ?? 0,
    max: action.selectionSlots ? Math.min(max, action.selectionSlots.length) : max,
    ...(uniqueProperty ? { uniqueProperty } : {}),
    ...(action.selectionStatSumMax ? { selectionStatSumMax: action.selectionStatSumMax } : {}),
    ...(action.selectionSlots ? { selectionSlots: action.selectionSlots } : {}),
  };
}

export function getMatchingDeckSelectionSlots(
  card: CardInstance,
  slots: NonNullable<DeckSelectionRule['selectionSlots']>,
  G?: GameState,
  playerId?: string,
  sourceCardId?: string,
): number[] {
  const resolvedSourceCardId = sourceCardId ?? G?.activeResolution?.sourceCardId;
  return slots.flatMap((restrictions, index) =>
    matchesRestrictions(card, restrictions, {
      G,
      playerId,
      sourceCardId: resolvedSourceCardId,
      skipProtectionCheck: true,
    })
      ? [index]
      : [],
  );
}

/** Values used to check selection constraints for the visible looked cards. */
export function getDeckSelectionPropertyValues(
  cards: readonly CardInstance[],
  rule: DeckSelectionRule,
  G?: GameState,
  ownerId?: string,
  sourceCardId?: string,
): DeckSelectionPropertyValues {
  const property = rule.uniqueProperty;
  const values: Record<string, unknown> = {};
  const selectionStatValues: Record<string, number> = {};
  for (const card of cards) {
    if (property) values[card.gameCardId] = getCardProperty(card, property);
    if (rule.selectionStatSumMax?.stat === 'currentBp') {
      selectionStatValues[card.gameCardId] = G
        ? getPower(card, G, ownerId)
        : resolveCardDefinition(card).power ?? Number.NaN;
    }
  }
  if (rule.selectionStatSumMax) values.selectionStatValues = selectionStatValues;
  if (rule.selectionSlots) {
    values.matchingSlots = getDeckSelectionSlotValues(
      cards,
      rule.selectionSlots,
      G,
      ownerId,
      sourceCardId,
    );
  }
  return values;
}

function getDeckSelectionSlotValues(
  cards: readonly CardInstance[],
  slots: NonNullable<DeckSelectionRule['selectionSlots']>,
  G?: GameState,
  ownerId?: string,
  sourceCardId?: string,
) {
  const playerId = G?.activeResolution?.playerId ?? ownerId;
  const resolvedSourceCardId = sourceCardId ?? G?.activeResolution?.sourceCardId;
  return Object.fromEntries(
    cards.map((card) => [
      card.gameCardId,
      getMatchingDeckSelectionSlots(card, slots, G, playerId, resolvedSourceCardId),
    ]),
  );
}

/** Every constraint a partial selection must satisfy. */
export function checkSelectionPrefix(
  selectedIds: readonly string[],
  candidateIds: Iterable<string>,
  rule: DeckSelectionRule,
  propertyValues: DeckSelectionPropertyValues,
): boolean {
  if (new Set(selectedIds).size !== selectedIds.length) return false;
  const candidates = candidateIds instanceof Set ? candidateIds : new Set(candidateIds);
  if (selectedIds.some((id) => !candidates.has(id))) return false;
  if (selectedIds.length > rule.max) return false;
  return (
    (!rule.uniqueProperty || hasUniquePropertyValues(selectedIds, propertyValues)) &&
    (!rule.selectionStatSumMax || isWithinSelectionStatSum(selectedIds, rule, propertyValues)) &&
    (!rule.selectionSlots || canAssignSelectionSlots(selectedIds, propertyValues.matchingSlots))
  );
}

function canAssignSelectionSlots(
  selectedIds: readonly string[],
  matchingSlots: DeckSelectionPropertyValues['matchingSlots'],
): boolean {
  const [firstId, secondId] = selectedIds;
  if (firstId === undefined) return true;
  const firstSlots = matchingSlots?.[firstId] ?? [];
  if (secondId === undefined) return firstSlots.length > 0;
  const secondSlots = matchingSlots?.[secondId] ?? [];
  return firstSlots.some((slot) => secondSlots.some((otherSlot) => otherSlot !== slot));
}

function hasUniquePropertyValues(
  selectedIds: readonly string[],
  propertyValues: DeckSelectionPropertyValues,
): boolean {
  const seen = new Set<unknown>();
  for (const id of selectedIds) {
    if (!Object.prototype.hasOwnProperty.call(propertyValues, id)) continue;
    const value = propertyValues[id];
    if (seen.has(value)) return false;
    seen.add(value);
  }
  return true;
}

function isWithinSelectionStatSum(
  selectedIds: readonly string[],
  rule: DeckSelectionRule,
  propertyValues: DeckSelectionPropertyValues,
): boolean {
  return isWithinSelectionStatLimit(
    selectedIds,
    rule.selectionStatSumMax!.value,
    (id) => propertyValues.selectionStatValues?.[id] ?? propertyValues[id],
  );
}

/** A selection that may be confirmed: a valid prefix that also meets minimum. */
export function isCompleteSelection(
  selectedIds: readonly string[],
  candidateIds: Iterable<string>,
  rule: DeckSelectionRule,
  propertyValues: DeckSelectionPropertyValues,
): boolean {
  return (
    selectedIds.length >= rule.min &&
    checkSelectionPrefix(selectedIds, candidateIds, rule, propertyValues)
  );
}

/** Unselected candidates that can be added without breaking the rule. */
export function selectableFromVisible(
  candidateIds: readonly string[],
  selectedIds: readonly string[],
  rule: DeckSelectionRule,
  propertyValues: DeckSelectionPropertyValues,
): string[] {
  const candidates = new Set(candidateIds);
  if (!checkSelectionPrefix(selectedIds, candidates, rule, propertyValues)) return [];
  return candidateIds.filter(
    (id) =>
      !selectedIds.includes(id) &&
      checkSelectionPrefix([...selectedIds, id], candidates, rule, propertyValues),
  );
}
