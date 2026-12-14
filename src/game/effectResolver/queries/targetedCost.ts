import type { AbilityCost, Field, GameState } from '@core-types';
import type { CardInstance } from '../../atoms/runtimeCard';
import { matchesRestrictions } from './matchesRestrictions';
import { canPayFieldOperationCost } from './canPayFieldOperationCost';

type SidelineTargetCost = NonNullable<AbilityCost['sidelineTarget']>;
function getSelectedIds(selectedCardId?: string | string[]): string[] {
  if (Array.isArray(selectedCardId)) return selectedCardId;
  return selectedCardId ? [selectedCardId] : [];
}

function matchesZone(restrictions: { zones?: string[] } | undefined, zone: string): boolean {
  return !restrictions?.zones || restrictions.zones.includes(zone);
}

function selectedTargetsAreValid(
  validTargets: CardInstance[],
  count: number,
  selectedCardId?: string | string[],
): boolean {
  const selectedIds = getSelectedIds(selectedCardId);
  if (selectedIds.length === 0) return validTargets.length >= count;
  if (selectedIds.length !== count || new Set(selectedIds).size !== count) return false;
  const validIds = new Set(validTargets.map((card) => card.gameCardId));
  return selectedIds.every((id) => validIds.has(id));
}

export function isInteractiveSidelineRemovalCost(cost: AbilityCost): boolean {
  return typeof cost.removeFromSidelineToRemoval === 'object';
}

export function getSidelineRemovalCostCount(cost: AbilityCost): number {
  return typeof cost.removeFromSidelineToRemoval === 'object'
    ? (cost.removeFromSidelineToRemoval.count ?? 1)
    : 1;
}

export function getValidSidelineRemovalCostCards(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
): CardInstance[] {
  const config = cost.removeFromSidelineToRemoval;
  if (typeof config !== 'object') return [];
  return field.sidelined.filter(
    (card) =>
      matchesZone(config.restrictions, 'sidelined') &&
      matchesRestrictions(card, config.restrictions, { G, sourceCardId }),
  );
}

export function canSatisfySidelineRemovalCost(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
  selectedCardId?: string | string[],
): boolean {
  const config = cost.removeFromSidelineToRemoval;
  if (!config) return true;
  if (config === true) return field.sidelined.length > 0;
  return selectedTargetsAreValid(
    getValidSidelineRemovalCostCards(G, field, cost, sourceCardId),
    config.count ?? 1,
    selectedCardId,
  );
}

function getValidSidelineTargetCards(
  G: GameState,
  field: Field,
  config: SidelineTargetCost,
  sourceCardId: string,
  payingPlayerId?: string,
  excludedCardId?: string,
): CardInstance[] {
  const ownerId = resolveFieldOwner(G, field, payingPlayerId);
  if (!ownerId) return [];
  return [
    ...field.frontLine.map((card) => ({ card, zone: 'frontLine' as const })),
    ...field.energyLine.map((card) => ({ card, zone: 'energyLine' as const })),
  ]
    .filter(
      ({ card, zone }) =>
        matchesZone(config.restrictions, zone) &&
        card.gameCardId !== excludedCardId &&
        matchesRestrictions(card, config.restrictions, { G, sourceCardId }) &&
        canPayFieldOperationCost(
          G,
          'sideline',
          card,
          ownerId,
          sourceCardId,
          G.activeResolution?.context,
        ),
    )
    .map(({ card }) => card);
}

function resolveFieldOwner(G: GameState, field: Field, explicitOwner?: string): string | undefined {
  if (explicitOwner) return explicitOwner;
  if (field === G.playerField) return G.playerId;
  if (field === G.playerTwoField) return G.playerTwoId;
  return undefined;
}

export function getValidSidelineTargetCostCards(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
): CardInstance[] {
  return cost.sidelineTarget
    ? getValidSidelineTargetCards(
        G,
        field,
        cost.sidelineTarget,
        sourceCardId,
        undefined,
        cost.sidelineSelf ? sourceCardId : undefined,
      )
    : [];
}

export function canSatisfySidelineTargetCost(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
  selectedCardId?: string | string[],
  payingPlayerId?: string,
): boolean {
  if (!cost.sidelineTarget) return true;
  return selectedTargetsAreValid(
    getValidSidelineTargetCards(
      G,
      field,
      cost.sidelineTarget,
      sourceCardId,
      payingPlayerId,
      cost.sidelineSelf ? sourceCardId : undefined,
    ),
    cost.sidelineTarget.count ?? 1,
    selectedCardId,
  );
}

export function getTargetedCostSelectionCount(cost: AbilityCost): number | undefined {
  if (cost.sidelineTarget) return cost.sidelineTarget.count ?? 1;
  if (isInteractiveSidelineRemovalCost(cost)) return getSidelineRemovalCostCount(cost);
  return undefined;
}
