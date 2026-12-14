import { getPower } from './getPower';
import { fitsLineMovementBatch } from '../../movement/lineMovementBatch';
import {
  CardInstance,
  EffectAction,
  GameState,
  LineMoveAction,
  ZoneChangeCause,
} from '@core-types';
import { canEnterFieldZone } from './canEnterFieldZone';
import { findCardContainer } from './findCardContainer';
import { getFrontLineLimitAfterPlacement } from './getFrontLineLimit';
import { getPlayerField } from './getPlayerField';
import { isImmobileLineMovement } from './isImmobileLineMovement';
import { isProtectedFromAction } from './isProtectedFromAction';
import { matchesRestrictions } from './matchesRestrictions';
import { getSavedActionResult } from '../../actions/saveActionResult';

export type LineZone = 'frontLine' | 'energyLine';

export type LineMoveOption = {
  sourceId: string;
  sourceZone: LineZone;
  destinationZone: LineZone;
  canMove: boolean;
  swapPartnerIds: string[];
};

export type SimulatedCardState = {
  zoneByCardId: Map<string, LineZone>;
  frontCount: number;
  energyCount: number;
};

function isLineZone(zone: string): zone is LineZone {
  return zone === 'frontLine' || zone === 'energyLine';
}

function getOppositeLine(zone: LineZone): LineZone {
  return zone === 'frontLine' ? 'energyLine' : 'frontLine';
}

export function getLineMovePlayerId(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
): string {
  if (action.restrictions?.targetField === 'opponent' || action.target === 'opponentDecision') {
    return G.playerId === playerId ? G.playerTwoId! : G.playerId!;
  }
  return playerId;
}

function getLineLimit(G: GameState, playerId: string, zone: LineZone, cardId: string): number {
  return zone === 'frontLine' ? getFrontLineLimitAfterPlacement(G, playerId, cardId) : 4;
}

function getLineCount(state: SimulatedCardState, zone: LineZone): number {
  return zone === 'frontLine' ? state.frontCount : state.energyCount;
}

export function adjustLineCount(state: SimulatedCardState, zone: LineZone, delta: number): void {
  if (zone === 'frontLine') {
    state.frontCount += delta;
  } else {
    state.energyCount += delta;
  }
}

export function getSelfLineState(G: GameState, playerId: string): SimulatedCardState {
  const field = getPlayerField(G, playerId);
  const zoneByCardId = new Map<string, LineZone>();

  for (const card of field.frontLine) {
    if (card) zoneByCardId.set(card.gameCardId, 'frontLine');
  }
  for (const card of field.energyLine) {
    if (card) zoneByCardId.set(card.gameCardId, 'energyLine');
  }

  return {
    zoneByCardId,
    frontCount: field.frontLine.filter(Boolean).length,
    energyCount: field.energyLine.filter(Boolean).length,
  };
}

function findLineCard(
  G: GameState,
  cardId: string,
): { card: CardInstance; zone: LineZone } | undefined {
  const source = findCardContainer(G, cardId);
  if (!source || !isLineZone(source.zone)) return undefined;

  const card = source.container.find((candidate) => candidate?.gameCardId === cardId);
  return card ? { card, zone: source.zone } : undefined;
}

function isAllowedByActionRestrictions(
  G: GameState,
  action: LineMoveAction,
  card: CardInstance,
  playerId: string,
  sourceCardId?: string,
  isSwapPartner = false,
): boolean {
  const container = findCardContainer(G, card.gameCardId);
  if (
    !isSwapPartner &&
    action.restrictions?.zones?.length &&
    !action.restrictions.zones.includes(container?.zone as LineZone)
  ) {
    return false;
  }
  const restrictions = action.restrictions
    ? { ...action.restrictions, targetField: undefined }
    : undefined;
  return matchesRestrictions(card, restrictions, {
    G,
    playerId,
    sourceCardId,
    isAreaEffect: isSwapPartner && action.target === 'opponentDecision',
  });
}

function canMoveSourceTo(
  G: GameState,
  card: CardInstance,
  playerId: string,
  destinationZone: LineZone,
  state: SimulatedCardState,
  cause: ZoneChangeCause,
  allowFieldReplacement: boolean,
): boolean {
  if (!canEnterFieldZone(G, card, playerId, destinationZone)) return false;
  if (isProtectedFromAction(G, card, 'moveToZone', playerId, destinationZone)) return false;
  if (isImmobileLineMovement(G, card, destinationZone, cause, playerId)) return false;
  return (
    allowFieldReplacement ||
    getLineCount(state, destinationZone) <
      getLineLimit(G, playerId, destinationZone, card.gameCardId)
  );
}

function fitsSwapFrontLineLimit(
  G: GameState,
  playerId: string,
  sourceZone: LineZone,
  sourceCard: CardInstance,
  partnerCard: CardInstance,
): boolean {
  const incoming = sourceZone === 'frontLine' ? partnerCard : sourceCard;
  const outgoing = sourceZone === 'frontLine' ? sourceCard : partnerCard;
  return (
    getPlayerField(G, playerId).frontLine.length <=
    getFrontLineLimitAfterPlacement(G, playerId, incoming.gameCardId, outgoing.gameCardId)
  );
}

function canSwapCards(
  G: GameState,
  sourceCard: CardInstance,
  sourceZone: LineZone,
  partnerCard: CardInstance,
  partnerZone: LineZone,
  playerId: string,
  cause: ZoneChangeCause,
  partnerChosenByOwner: boolean,
): boolean {
  if (!canEnterFieldZone(G, sourceCard, playerId, partnerZone)) return false;
  if (
    !canEnterFieldZone(G, partnerCard, playerId, sourceZone) ||
    !fitsSwapFrontLineLimit(G, playerId, sourceZone, sourceCard, partnerCard)
  )
    return false;
  if (isProtectedFromAction(G, sourceCard, 'moveToZone', playerId, partnerZone)) return false;
  if (
    isProtectedFromAction(G, partnerCard, 'moveToZone', playerId, sourceZone, partnerChosenByOwner)
  )
    return false;
  if (isImmobileLineMovement(G, sourceCard, partnerZone, cause, playerId)) return false;
  if (isImmobileLineMovement(G, partnerCard, sourceZone, cause, playerId)) return false;
  return true;
}

function findEligibleLineMoveSource(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceId: string,
  sourceCardId?: string,
) {
  if (action.target === 'self' && sourceId !== sourceCardId) return undefined;
  const savedResultKey = action.restrictions?.savedResultKey;
  if (savedResultKey && !getSavedActionResult(G, savedResultKey).includes(sourceId))
    return undefined;
  const source = findLineCard(G, sourceId);
  if (source && isAllowedByActionRestrictions(G, action, source.card, playerId, sourceCardId))
    return source;
}

function getEligibleSwapPartnerIds(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceCard: CardInstance,
  currentZone: LineZone,
  destinationZone: LineZone,
  sourceCardId: string | undefined,
  blockedPartnerIds: Set<string>,
  cause: ZoneChangeCause,
): string[] {
  const partnerCards = getPlayerField(G, playerId)[destinationZone].filter(Boolean);

  const requiresHigherBp = action.swapPartnerBp === 'higher';
  const sourceBp = requiresHigherBp ? getPower(sourceCard, G, playerId) : 0;

  return partnerCards
    .filter(
      (partner) =>
        partner.gameCardId !== sourceCard.gameCardId && !blockedPartnerIds.has(partner.gameCardId),
    )
    .filter((partner) => !requiresHigherBp || getPower(partner, G, playerId) > sourceBp)
    .filter((partner) =>
      isAllowedByActionRestrictions(G, action, partner, playerId, sourceCardId, true),
    )
    .filter((partner) =>
      canSwapCards(
        G,
        sourceCard,
        currentZone,
        partner,
        destinationZone,
        playerId,
        cause,
        action.target === 'opponentDecision',
      ),
    )
    .map((partner) => partner.gameCardId);
}

export function getLineMoveOption(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceId: string,
  sourceCardId?: string,
  state: SimulatedCardState = getSelfLineState(G, playerId),
  blockedPartnerIds: Set<string> = new Set(),
  cause: ZoneChangeCause = { category: 'ability', sourceCardId, sourcePlayerId: playerId },
): LineMoveOption | undefined {
  const source = findEligibleLineMoveSource(G, action, playerId, sourceId, sourceCardId);
  const currentZone = state.zoneByCardId.get(sourceId);
  if (!source || !currentZone) return undefined;
  const destinationZone = getOppositeLine(currentZone);
  return {
    sourceId,
    sourceZone: currentZone,
    destinationZone,
    canMove: canMoveSourceTo(
      G,
      source.card,
      playerId,
      destinationZone,
      state,
      cause,
      action.target === 'self' || !!action.allowFieldReplacement,
    ),
    swapPartnerIds: getEligibleSwapPartnerIds(
      G,
      action,
      playerId,
      source.card,
      currentZone,
      destinationZone,
      sourceCardId,
      blockedPartnerIds,
      cause,
    ),
  };
}

/** Each member must be able to move or take a distinct, non-source partner.
 * Try alternatives so a flexible first member never consumes the only option
 * for a later one. The final projected lines must fit without displacement. */
function canResolveGroup(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceCardId: string | undefined,
  sourceIds: string[],
): boolean {
  if (!sourceIds.length || new Set(sourceIds).size !== sourceIds.length) return false;
  const cause: ZoneChangeCause = { category: 'ability', sourceCardId, sourcePlayerId: playerId };
  const search = (index: number, state: SimulatedCardState, cardIds: string[]): boolean => {
    if (index === sourceIds.length)
      return fitsLineMovementBatch(G, { playerId, cardIds, removals: [] }, cause);
    const option = getLineMoveOption(
      G,
      action,
      playerId,
      sourceIds[index],
      sourceCardId,
      state,
      new Set(cardIds),
      cause,
    );
    if (!option) return false;
    if (option.canMove) {
      const moved = { ...state };
      adjustLineCount(moved, option.sourceZone, -1);
      adjustLineCount(moved, option.destinationZone, 1);
      if (search(index + 1, moved, cardIds)) return true;
    }
    return option.swapPartnerIds.some((id) => search(index + 1, state, [...cardIds, id]));
  };
  return search(0, getSelfLineState(G, playerId), sourceIds);
}

function nextAction({ activeResolution }: GameState) {
  return activeResolution?.ability?.actions[(activeResolution.actionIndex ?? 0) + 1];
}

export function filterSavedLineMoveChoices(
  G: GameState,
  action: EffectAction,
  playerId: string,
  sourceCardId: string | undefined,
  candidates: string[],
  move: EffectAction | undefined = nextAction(G),
): string[] {
  if (action.type !== 'chooseTarget' || !action.resultKey) return candidates;
  if (move?.type !== 'lineMove' || move.restrictions?.savedResultKey !== action.resultKey)
    return candidates;
  // The candidate is not saved until confirmation. Test the prospective set
  // directly, leaving every other movement restriction intact.
  const proposed = { ...move, restrictions: { ...move.restrictions, savedResultKey: undefined } };
  if (!move.simultaneous) {
    const movable = new Set(getValidLineMoveSourceIds(G, proposed, playerId, sourceCardId));
    return candidates.filter((id) => movable.has(id));
  }
  if (action.saveMode !== 'append') return candidates;
  const saved = getSavedActionResult(G, action.resultKey);
  return candidates.filter((id) =>
    canResolveGroup(G, proposed, playerId, sourceCardId, [...saved, id]),
  );
}

export function getValidLineMoveSourceIds(
  G: GameState,
  action: LineMoveAction,
  playerId: string,
  sourceCardId?: string,
): string[] {
  const linePlayerId = getLineMovePlayerId(G, action, playerId);
  if (action.simultaneous) {
    const selected = getSavedActionResult(G, action.restrictions?.savedResultKey);
    return canResolveGroup(G, action, linePlayerId, sourceCardId, selected) ? [...selected] : [];
  }
  const cause: ZoneChangeCause = {
    category: 'ability',
    sourceCardId,
    sourcePlayerId: playerId,
  };
  const field = getPlayerField(G, linePlayerId);
  const sourceIds = [...field.frontLine, ...field.energyLine]
    .filter(Boolean)
    .map((card) => card.gameCardId);

  return sourceIds.filter((sourceId) => {
    const option = getLineMoveOption(
      G,
      action,
      linePlayerId,
      sourceId,
      sourceCardId,
      undefined,
      new Set(),
      cause,
    );
    return !!option && (option.canMove || option.swapPartnerIds.length > 0);
  });
}
