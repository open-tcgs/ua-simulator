import { CardInstance, CardRestrictions, GameState, PlaceUnderAction } from '@core-types';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { isFieldLineZone } from '../../movement/placement';
import { getOpponentField } from './getOpponentField';
import { getPlayerField } from './getPlayerField';
import { matchesRestrictions } from './matchesRestrictions';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { resolveDestinationTargetId } from './resolveDestinationTargetId';

interface PlaceUnderMatchContext {
  G: GameState;
  sourceCardId?: string;
  playerId: string;
  chosenTargets?: string[];
  skipProtectionCheck?: boolean;
}

export function matchesPlaceUnderRestrictions(
  card: CardInstance,
  restrictions: CardRestrictions,
  context: PlaceUnderMatchContext,
): boolean {
  const resultKey = restrictions.savedResultKey;
  if (resultKey) {
    if (!getSavedActionResult(context.G, resultKey).includes(card.gameCardId)) return false;
    if (restrictions.zones) {
      const currentZone = findCardContainer(context.G, card.gameCardId)?.zone;
      if (!restrictions.zones.some((zone) => zone === currentZone)) return false;
    }
  }
  return matchesRestrictions(card, restrictions, context);
}

export function matchesPlaceUnderSourceParent(
  cardId: string,
  restrictions: CardRestrictions | undefined,
  context: PlaceUnderMatchContext,
): boolean {
  if (!restrictions) return true;
  const { G } = context;
  const attachment = findCardContainer(G, cardId);
  if (attachment?.zone !== 'under' || !attachment.parentCardId) return false;

  const parentId = attachment.parentCardId;
  if (restrictions.zones) {
    const parentZone = findCardContainer(G, parentId)?.zone;
    if (!restrictions.zones.some((zone) => zone === parentZone)) return false;
  }
  const parent = findCardById(G, parentId);
  return (
    !!parent &&
    matchesPlaceUnderRestrictions(parent, restrictions, { ...context, skipProtectionCheck: true })
  );
}

export function getValidPlaceUnderSourceIds(
  G: GameState,
  action: PlaceUnderAction,
  playerId: string,
  sourceCardId?: string,
): string[] {
  const context = { G, sourceCardId, playerId };
  if (action.destinationTarget) {
    const destinationId = resolveDestinationTargetId(
      G.activeResolution,
      action.destinationTarget,
      sourceCardId,
    );
    const destinationCard = destinationId ? findCardById(G, destinationId) : undefined;
    if (
      !destinationCard ||
      !matchesPlaceUnderRestrictions(destinationCard, action.destinationRestrictions, context)
    ) {
      return [];
    }
  }

  const destinationIds = getValidPlaceUnderDestinationIds(G, action, playerId, sourceCardId);
  if (destinationIds.length === 0) {
    return [];
  }

  if (action.sourceTarget) {
    if (!sourceCardId) return [];
    const sourceCard = findCardById(G, sourceCardId);
    if (!sourceCard) return [];
    return matchesPlaceUnderRestrictions(sourceCard, action.sourceRestrictions, context)
      ? [sourceCardId]
      : [];
  }

  return collectCandidateCards(G, playerId, action.sourceRestrictions, true)
    .filter((card) => canChangeHost(G, card.gameCardId, destinationIds))
    .filter((card) =>
      matchesPlaceUnderSourceParent(card.gameCardId, action.parentRestrictions, context),
    )
    .filter((card) =>
      matchesPlaceUnderRestrictions(card, action.sourceRestrictions, {
        ...context,
        chosenTargets: action.chosenTargets,
      }),
    )
    .map((card) => card.gameCardId);
}

function canChangeHost(G: GameState, cardId: string, destinationIds: string[]): boolean {
  const hostId = findCardContainer(G, cardId)?.parentCardId;
  return !hostId || destinationIds.some((id) => id !== hostId);
}

function getBoundHostId(
  G: GameState,
  target: PlaceUnderAction['destinationTarget'],
  sourceCardId?: string,
) {
  if (!target) return undefined;
  const active = G.activeResolution;
  const host = resolveDestinationTargetId(active, target, sourceCardId);
  if (target === 'causalSource') {
    return host && isFieldLineZone(findCardContainer(G, host)?.zone ?? '') ? host : undefined;
  }
  return target === 'triggeringCard' ? host : (active?.placeUnderTargetDestinationId ?? host);
}

export function getValidPlaceUnderDestinationIds(
  G: GameState,
  action: PlaceUnderAction,
  playerId: string,
  sourceCardId?: string,
): string[] {
  const boundId = getBoundHostId(G, action.destinationTarget, sourceCardId);
  if (action.destinationTarget && !boundId) return [];
  return collectCandidateCards(G, playerId, action.destinationRestrictions)
    .filter((card) => !boundId || card.gameCardId === boundId)
    .filter((card) =>
      matchesPlaceUnderRestrictions(card, action.destinationRestrictions, {
        G,
        sourceCardId,
        playerId,
      }),
    )
    .map((card) => card.gameCardId);
}

function collectCandidateCards(
  G: GameState,
  playerId: string,
  restrictions: CardRestrictions,
  allowAttachments = false,
): CardInstance[] {
  const targetField = restrictions.targetField;
  const ownField = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const fields =
    targetField === 'any'
      ? [ownField, opponentField]
      : targetField === 'opponent'
        ? [opponentField]
        : [ownField];

  const zones = restrictions.zones ?? ['frontLine', 'energyLine'];

  return fields
    .flatMap((field) =>
      zones.flatMap((zone) => {
        switch (zone) {
          case 'frontLine':
          case 'energyLine':
          case 'removal':
          case 'hand':
          case 'deck':
          case 'sidelined':
          case 'life':
            return field[zone];
          case 'under':
            return allowAttachments
              ? [...field.frontLine, ...field.energyLine].flatMap((host) => host?.cardsUnder ?? [])
              : [];
          default:
            return [];
        }
      }),
    )
    .filter((card): card is CardInstance => !!card);
}

/** A source batch is placed under at most one host, independently of source count. */
export function isPlaceUnderDestinationSelectionValid(
  action: PlaceUnderAction,
  targets: readonly string[],
): boolean {
  const restrictions = action.destinationRestrictions;
  const min = restrictions.minSelection ?? 1;
  const max = Math.min(restrictions.maxSelection ?? 1, 1);
  return (
    targets.length >= min &&
    targets.length <= max &&
    (!restrictions.allowedSelectionCounts ||
      restrictions.allowedSelectionCounts.includes(targets.length))
  );
}
