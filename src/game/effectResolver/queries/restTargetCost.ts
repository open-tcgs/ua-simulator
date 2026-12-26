import type { AbilityCost, Field, GameEvent, GameState } from '@core-types';
import { resolveTurnPhase } from '../../turnPhase';
import type { CardInstance } from '../../atoms/runtimeCard';
import { matchesRestrictions } from './matchesRestrictions';
import { canPayFieldOperationCost } from './canPayFieldOperationCost';

export type CostOrigin = 'ability' | 'targetingTax';

export function restCostEvent(
  G: GameState,
  cardId: string,
  sourceCardId: string,
  playerId: string,
  origin: CostOrigin,
): GameEvent {
  return {
    type: 'cardRested',
    phase: resolveTurnPhase(G),
    cardId,
    causeCardId: sourceCardId,
    playerId,
    reason: 'cost',
    zoneChangeCause:
      origin === 'targetingTax'
        ? { category: 'cost' }
        : {
            category: 'cost',
            kind: 'paidCost',
            sourceCardId,
            sourcePlayerId: G.activeResolution?.playerId ?? playerId,
            sourceAbilityId: G.activeResolution?.ability?.id,
          },
  };
}

type RestTargetCost = NonNullable<AbilityCost['restTarget']>;
type RestTargetGroup = NonNullable<RestTargetCost['targetGroups']>[number];

function getSelectedIds(selectedCardId?: string | string[]): string[] {
  if (Array.isArray(selectedCardId)) return selectedCardId;
  return selectedCardId ? [selectedCardId] : [];
}

function getFieldCards(field: Field): CardInstance[] {
  return [...field.frontLine, ...field.energyLine];
}

function getFieldCardsWithZones(
  field: Field,
): Array<{ card: CardInstance; zone: 'frontLine' | 'energyLine' }> {
  return [
    ...field.frontLine.map((card) => ({ card, zone: 'frontLine' as const })),
    ...field.energyLine.map((card) => ({ card, zone: 'energyLine' as const })),
  ];
}

function getGroupCount(group: RestTargetGroup): number {
  return group.count ?? 1;
}

export function getRestTargetGroups(cost: AbilityCost): RestTargetGroup[] {
  return cost.restTarget?.targetGroups ?? [];
}

export function hasRestTargetGroups(cost: AbilityCost): boolean {
  return getRestTargetGroups(cost).length > 0;
}

export function getRestTargetSelectionCount(cost: AbilityCost): number {
  const groups = getRestTargetGroups(cost);
  if (!groups.length) return 1;
  return groups.reduce((total, group) => total + getGroupCount(group), 0);
}

function getValidRestTargetsForRestrictions(
  G: GameState,
  field: Field,
  sourceCardId: string,
  restrictions: RestTargetGroup['restrictions'] | RestTargetCost['restrictions'],
  excludedIds: Set<string>,
  origin: CostOrigin = 'ability',
): CardInstance[] {
  const payingPlayerId = field === G.playerTwoField ? '1' : '0';
  const context = G.activeResolution?.context;
  return getFieldCardsWithZones(field)
    .filter(
      ({ card, zone }) =>
        card.restForDuration === 0 &&
        (origin === 'targetingTax' || card.gameCardId !== sourceCardId) &&
        !excludedIds.has(card.gameCardId) &&
        (!restrictions?.zones || restrictions.zones.includes(zone)) &&
        matchesRestrictions(card, restrictions, {
          G,
          sourceCardId,
          playerId: payingPlayerId,
          turnPlayerId: context?.turnPlayerId,
          skipProtectionCheck: true,
        }) &&
        canPayFieldOperationCost(G, 'rest', card, payingPlayerId, sourceCardId, context),
    )
    .map(({ card }) => card);
}

export function getCurrentRestTargetGroup(
  cost: AbilityCost,
  selectedCardIds: string[],
): RestTargetGroup | undefined {
  const groups = getRestTargetGroups(cost);
  let offset = 0;
  for (const group of groups) {
    const count = getGroupCount(group);
    if (selectedCardIds.length < offset + count) return group;
    offset += count;
  }
  return undefined;
}

export function getCurrentRestTargetGroupIndex(
  cost: AbilityCost,
  selectedCardIds: string[],
): number | undefined {
  const groups = getRestTargetGroups(cost);
  let offset = 0;
  for (let index = 0; index < groups.length; index++) {
    const count = getGroupCount(groups[index]);
    if (selectedCardIds.length < offset + count) return index;
    offset += count;
  }
  return undefined;
}

export function getValidRestCostTargets(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
  selectedCardIds: string[] = [],
  origin: CostOrigin = 'ability',
): string[] {
  if (!cost.restTarget) return [];

  const excludedIds = new Set(selectedCardIds);
  const currentGroup = getCurrentRestTargetGroup(cost, selectedCardIds);
  const restrictions = currentGroup?.restrictions ?? cost.restTarget.restrictions;

  return getValidRestTargetsForRestrictions(
    G,
    field,
    sourceCardId,
    restrictions,
    excludedIds,
    origin,
  ).map((card) => card.gameCardId);
}

function canSatisfyRemainingGroups(
  G: GameState,
  field: Field,
  groups: RestTargetGroup[],
  sourceCardId: string,
  groupIndex: number,
  excludedIds: Set<string>,
): boolean {
  if (groupIndex >= groups.length) return true;

  const group = groups[groupIndex];
  const candidates = getValidRestTargetsForRestrictions(
    G,
    field,
    sourceCardId,
    group.restrictions,
    excludedIds,
  );
  const count = getGroupCount(group);
  if (candidates.length < count) return false;

  function choose(startIndex: number, chosen: string[]): boolean {
    if (chosen.length === count) {
      const nextExcluded = new Set(excludedIds);
      chosen.forEach((id) => nextExcluded.add(id));
      return canSatisfyRemainingGroups(
        G,
        field,
        groups,
        sourceCardId,
        groupIndex + 1,
        nextExcluded,
      );
    }

    for (let index = startIndex; index < candidates.length; index++) {
      if (choose(index + 1, [...chosen, candidates[index].gameCardId])) return true;
    }
    return false;
  }

  return choose(0, []);
}

function canSatisfySelectedGroups(
  G: GameState,
  field: Field,
  groups: RestTargetGroup[],
  sourceCardId: string,
  selectedIds: string[],
): boolean {
  if (selectedIds.length !== groups.reduce((total, group) => total + getGroupCount(group), 0)) {
    return false;
  }

  const seen = new Set<string>();
  let offset = 0;
  for (const group of groups) {
    const count = getGroupCount(group);
    const groupIds = selectedIds.slice(offset, offset + count);
    for (const id of groupIds) {
      if (seen.has(id)) return false;
      const matchesGroup = getValidRestTargetsForRestrictions(
        G,
        field,
        sourceCardId,
        group.restrictions,
        seen,
      ).some((card) => card.gameCardId === id);
      if (!matchesGroup) return false;
      seen.add(id);
    }
    offset += count;
  }

  return true;
}

export function canSatisfyRestTargetCost(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
  selectedCardId?: string | string[],
  origin: CostOrigin = 'ability',
): boolean {
  if (!cost.restTarget) return true;

  const groups = getRestTargetGroups(cost);
  const selectedIds = getSelectedIds(selectedCardId);

  if (!groups.length) {
    const validTargets = getValidRestCostTargets(G, field, cost, sourceCardId, [], origin);
    if (selectedIds.length > 0) {
      return selectedIds.length === 1 && validTargets.includes(selectedIds[0]);
    }
    return validTargets.length > 0;
  }

  if (selectedIds.length > 0) {
    return canSatisfySelectedGroups(G, field, groups, sourceCardId, selectedIds);
  }

  return canSatisfyRemainingGroups(G, field, groups, sourceCardId, 0, new Set());
}

export function getSelectedRestTargetCards(
  G: GameState,
  field: Field,
  cost: AbilityCost,
  sourceCardId: string,
  selectedCardId?: string | string[],
  origin: CostOrigin = 'ability',
): CardInstance[] {
  if (!cost.restTarget) return [];

  const selectedIds = getSelectedIds(selectedCardId);
  if (selectedIds.length > 0) {
    return selectedIds
      .map((id) => getFieldCards(field).find((card) => card.gameCardId === id))
      .filter((card): card is CardInstance => !!card);
  }

  const groups = getRestTargetGroups(cost);
  if (!groups.length) {
    const targetId = getValidRestCostTargets(G, field, cost, sourceCardId, [], origin)[0];
    const target = getFieldCards(field).find((card) => card.gameCardId === targetId);
    return target ? [target] : [];
  }

  return [];
}
