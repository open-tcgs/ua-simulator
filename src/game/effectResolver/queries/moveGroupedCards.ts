import { CardInstance, GameState, MoveGroupedCardsAction } from '@core-types';
import { getPlayerField } from './getPlayerField';
import { getZoneCards } from './getZoneCards';
import { matchesRestrictions } from './matchesRestrictions';
import { findCardById } from './findCardById';
import { canEnterFieldZone } from './canEnterFieldZone';
import { resolveOtherLineDestination } from './resolveOtherLineDestination';

type GroupAssignment = {
  counts: number[];
  valid: boolean;
};

function assignSelectedCardsToGroups(
  G: GameState,
  action: MoveGroupedCardsAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
): GroupAssignment {
  const counts = action.groups.map(() => 0);

  for (const targetId of targetIds) {
    const card = findCardById(G, targetId);
    if (!card) return { counts, valid: false };

    const groupIndex = action.groups.findIndex((group) =>
      matchesRestrictions(card, group.restrictions, { G, sourceCardId, playerId }),
    );
    if (groupIndex < 0) return { counts, valid: false };

    counts[groupIndex]++;
  }

  return { counts, valid: true };
}

export function getValidMoveGroupedCardTargets(
  G: GameState,
  action: MoveGroupedCardsAction,
  playerId: string,
  sourceCardId: string,
): string[] {
  const field = getPlayerField(G, playerId);
  const cards = getZoneCards(field, action.sourceZone).filter(
    (card): card is CardInstance => !!card,
  );
  const effectiveDestination = resolveOtherLineDestination(
    action.destinationZone,
    action.sourceZone,
  );

  return cards
    .filter((card) => canEnterFieldZone(G, card, playerId, effectiveDestination))
    .filter((card) =>
      action.groups.some((group) =>
        matchesRestrictions(card, group.restrictions, { G, sourceCardId, playerId }),
      ),
    )
    .map((card) => card.gameCardId);
}

export function isMoveGroupedCardsSelectionValid(
  G: GameState,
  action: MoveGroupedCardsAction,
  sourceCardId: string,
  playerId: string,
  targetIds: string[],
): boolean {
  const assignment = assignSelectedCardsToGroups(G, action, sourceCardId, playerId, targetIds);
  if (!assignment.valid) return false;

  const minPerGroup = action.minPerGroup ?? 0;
  if (assignment.counts.some((count) => count < minPerGroup)) return false;
  if (
    action.maxPerGroup !== undefined &&
    assignment.counts.some((count) => count > action.maxPerGroup!)
  ) {
    return false;
  }

  if (action.selectionRelation === 'equalCounts') {
    return assignment.counts.every((count) => count === assignment.counts[0]);
  }

  return false;
}
