import type { EffectAction, GameState, PendingAbility } from '@core-types';
import { isWithinSelectionStatLimit } from '../../queries/selectionStatSum';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getPower } from './getPower';

export type FieldSelectionContext = Pick<PendingAbility, 'sourceCardId' | 'playerId' | 'context'>;

export function getFieldSelectionStatLimit(
  G: GameState,
  action: EffectAction | undefined,
  scope: FieldSelectionContext,
): number | undefined {
  if (action?.type !== 'sideline') return undefined;
  if (
    !action.restrictions?.selectionStatSumMax &&
    !action.conditionalRestrictions?.some((item) => item.restrictions.selectionStatSumMax)
  )
    return undefined;
  return getEffectiveRestrictions(
    G,
    action,
    scope.sourceCardId,
    scope.playerId,
    scope.context ?? G.activeResolution?.context,
  ).selectionStatSumMax?.value;
}

function readCurrentBp(G: GameState, id: string): number | undefined {
  const card = findCardById(G, id);
  const location = findCardContainer(G, id);
  return card && location ? getPower(card, G, location.playerId) : undefined;
}

export function isWithinFieldSelectionStatSum(
  G: GameState,
  action: EffectAction | undefined,
  ids: readonly string[],
  scope: FieldSelectionContext,
): boolean {
  const limit = getFieldSelectionStatLimit(G, action, scope);
  return (
    limit === undefined || isWithinSelectionStatLimit(ids, limit, (id) => readCurrentBp(G, id))
  );
}

export function canMeetFieldSelectionMinimum(
  G: GameState,
  action: EffectAction,
  candidates: readonly string[],
  minimum: number,
  scope: FieldSelectionContext,
): boolean {
  if (minimum === 0) return true;
  const limit = getFieldSelectionStatLimit(G, action, scope);
  if (limit === undefined) return true;
  // Capped field selections share one pool of independently eligible cards.
  const values = [...new Set(candidates)]
    .map((id) => readCurrentBp(G, id))
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
    .sort((first, second) => first - second);
  return (
    values.length >= minimum &&
    values.slice(0, minimum).reduce((total, value) => total + value, 0) <= limit
  );
}

export function filterFieldSelectionByStatSum(
  G: GameState,
  action: EffectAction | undefined,
  candidates: string[],
  scope: FieldSelectionContext,
  selected: readonly string[] = [],
  replacesSelection = false,
): string[] {
  const limit = getFieldSelectionStatLimit(G, action, scope);
  if (limit === undefined) return candidates;
  const prefix = replacesSelection ? [] : selected;
  return candidates.filter(
    (id) =>
      selected.includes(id) ||
      isWithinSelectionStatLimit([...prefix, id], limit, (cardId) => readCurrentBp(G, cardId)),
  );
}
