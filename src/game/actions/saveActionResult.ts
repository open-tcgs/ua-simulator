import { GameState } from '@core-types';
import type { PlayedCardEvent } from '../../types/gameEvent/playedCard';
import type { CompletedActionResult } from '../../types/gameState/resolution/activeResolution';
import type { CompletedPlayFilter } from '../../types/rules/conditions/history/savedResultCardMatch';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { findCardById } from '../effectResolver/queries/findCardById';
import { getEmptySlotPlayDestinations } from '../effectResolver/queries/emptySlotPlay';
import { getEffectPlayValidDestinations } from '../effectResolver/queries/checkPlayRestrictions';

type SavedResultOwner = NonNullable<GameState['pendingPlayCard']>['savedResultOwner'];

export function getActiveSavedResultOwner(G: GameState): SavedResultOwner | undefined {
  const active = G.activeResolution;
  if (!active) return undefined;
  return {
    ...(active.correlationId ? { correlationId: active.correlationId } : {}),
    ...(active.sourceCardId ? { sourceCardId: active.sourceCardId } : {}),
    ...(active.ability?.id ? { abilityId: active.ability.id } : {}),
  };
}

function ownsSavedResult(G: GameState, owner: SavedResultOwner | undefined): boolean {
  const active = getActiveSavedResultOwner(G);
  if (!active || !owner) return false;
  // Correlation is the resolution identity. Without it, matching the
  // remaining fields could attribute a deferred play to a later resolution
  // that happens to reuse the same source card and ability.
  if (!owner.correlationId || !active.correlationId) return false;
  const fields = [
    ['correlationId', owner.correlationId],
    ['sourceCardId', owner.sourceCardId],
    ['abilityId', owner.abilityId],
  ] as const;
  return (
    fields.some(([, value]) => value !== undefined) &&
    fields.every(([key, value]) => value === undefined || value === active[key])
  );
}

export function appendPendingSavedActionResult(
  G: GameState,
  pendingPlayCard: GameState['pendingPlayCard'],
  cardId: string,
  eventStart: number,
): void {
  if (!pendingPlayCard?.saveResultAs || !ownsSavedResult(G, pendingPlayCard.savedResultOwner))
    return;
  appendSavedPlayResult(G, pendingPlayCard.saveResultAs, cardId, eventStart);
}

export function getCompletedPendingPlayCardIds(G: GameState): string[] {
  const pending = G.pendingPlayCard;
  if (!pending?.saveResultAs || !ownsSavedResult(G, pending.savedResultOwner)) return [];
  return getCompletedResultCardIds(G, pending.saveResultAs, {});
}

export function appendSavedPlayResult(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
  eventStart: number,
): void {
  appendSavedActionResult(G, resultKey, cardId);
  const active = G.activeResolution;
  if (!resultKey || !active) return;

  const event = G.turnHistory.events
    .slice(eventStart)
    .find(
      (candidate): candidate is PlayedCardEvent =>
        candidate.type === 'playedCard' && candidate.cardId === cardId,
    );
  if (!event) return;

  const previous = active.completedActionResults?.[resultKey];
  const entries = previous?.kind === 'play' ? previous.entries : [];
  if (entries.some((entry) => entry.cardId === cardId)) return;
  active.completedActionResults = {
    ...active.completedActionResults,
    [resultKey]: {
      kind: 'play',
      entries: [
        ...entries,
        { cardId, fromZone: event.originalSourceZone, raid: event.isRaid === true },
      ],
    },
  };
}

export function appendSavedSidelineResult(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
  eventStart: number,
): void {
  appendSavedActionResult(G, resultKey, cardId);
  const active = G.activeResolution;
  if (!resultKey || !active) return;

  const completed = G.turnHistory.events
    .slice(eventStart)
    .some(
      (event) =>
        event.type === 'sidelined' && event.cardId === cardId && event.from !== 'sidelined',
    );
  if (!completed) return;

  const previous = active.completedActionResults?.[resultKey];
  const entries = previous?.kind === 'sideline' ? previous.entries : [];
  if (entries.some((entry) => entry.cardId === cardId)) return;
  active.completedActionResults = {
    ...active.completedActionResults,
    [resultKey]: { kind: 'sideline', entries: [...entries, { cardId }] },
  };
}

export function getCompletedResultCardIds(
  G: GameState,
  resultKey: string | undefined,
  filter?: CompletedPlayFilter,
): string[] {
  const result = resultKey ? G.activeResolution?.completedActionResults?.[resultKey] : undefined;
  if (filter) return filterCompletedPlays(result, filter);
  return result?.entries?.map((entry) => entry.cardId) ?? getSavedActionResult(G, resultKey);
}

function filterCompletedPlays(
  result: CompletedActionResult | undefined,
  filter: CompletedPlayFilter,
): string[] {
  if (result?.kind !== 'play') return [];
  return result.entries
    .filter(
      (entry) =>
        (filter.fromZone === undefined || entry.fromZone === filter.fromZone) &&
        (filter.raid === undefined || entry.raid === filter.raid),
    )
    .map((entry) => entry.cardId);
}

export function initializeCompletedActionResult(
  G: GameState,
  resultKey: string | undefined,
  kind: CompletedActionResult['kind'],
): void {
  initializeSavedActionResult(G, resultKey);
  const active = G.activeResolution;
  if (!resultKey || !active) return;
  active.completedActionResults = {
    ...active.completedActionResults,
    [resultKey]: { kind, entries: [] },
  };
}

export function initializeSavedActionResult(G: GameState, resultKey?: string): void {
  if (!resultKey || !G.activeResolution) return;
  const consumed = { ...(G.activeResolution.consumedSavedActionResults ?? {}) };
  delete consumed[resultKey];
  if (G.activeResolution.completedActionResults) {
    delete G.activeResolution.completedActionResults[resultKey];
  }
  G.activeResolution.savedActionResults = {
    ...(G.activeResolution.savedActionResults ?? {}),
    [resultKey]: [],
  };
  const savedActionResultBps = { ...(G.activeResolution.savedActionResultBps ?? {}) };
  savedActionResultBps[resultKey] = {};
  G.activeResolution.savedActionResultBps = savedActionResultBps;
  G.activeResolution.consumedSavedActionResults =
    Object.keys(consumed).length > 0 ? consumed : undefined;
}

export function appendSavedActionResult(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
): void {
  if (!resultKey || !G.activeResolution) return;
  const savedActionResults = G.activeResolution.savedActionResults ?? {};
  G.activeResolution.savedActionResults = {
    ...savedActionResults,
    [resultKey]: [...(savedActionResults[resultKey] ?? []), cardId],
  };
}

export function appendSavedActionResultBp(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
  bp: number,
): void {
  if (!resultKey || !G.activeResolution) return;
  const savedActionResultBps = { ...(G.activeResolution.savedActionResultBps ?? {}) };
  savedActionResultBps[resultKey] = {
    ...(savedActionResultBps[resultKey] ?? {}),
    [cardId]: bp,
  };
  G.activeResolution.savedActionResultBps = savedActionResultBps;
}

export function recordSuccessfulSavedMove(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
  destinationZone: string,
  eventStart: number,
  fallbackBp?: number,
): boolean {
  const event = G.turnHistory.events
    .slice(eventStart)
    .reverse()
    .find((candidate) => candidate.type === 'movedToZone' && candidate.cardId === cardId);
  if (!event || event.type !== 'movedToZone' || event.to !== destinationZone) return false;
  appendSavedActionResult(G, resultKey, cardId);
  appendSavedActionResultBp(G, resultKey, cardId, event.currentBpBeforeMove ?? fallbackBp ?? 0);
  return true;
}

export function setSavedActionResult(
  G: GameState,
  resultKey: string | undefined,
  cardIds: string[],
): void {
  if (!resultKey || !G.activeResolution) return;
  G.activeResolution.savedActionResults = {
    ...(G.activeResolution.savedActionResults ?? {}),
    [resultKey]: [...cardIds],
  };
}

export function getSavedActionResult(G: GameState, resultKey: string | undefined): string[] {
  if (!resultKey) return [];
  return G.activeResolution?.savedActionResults?.[resultKey] ?? [];
}

export function isExcludedSavedResultCard(
  G: GameState | undefined,
  resultKey: string | undefined,
  cardId: string,
): boolean {
  return !!G && !!resultKey && getSavedActionResult(G, resultKey).includes(cardId);
}

export function consumeSavedActionResult(
  G: GameState,
  resultKey: string | undefined,
  cardId: string,
): void {
  if (!resultKey || !G.activeResolution) return;
  const consumed = G.activeResolution.consumedSavedActionResults ?? {};
  G.activeResolution.consumedSavedActionResults = {
    ...consumed,
    [resultKey]: [...(consumed[resultKey] ?? []), cardId],
  };
}

export function getSavedActionResultRemainder(
  G: GameState,
  resultKey: string | undefined,
): string[] {
  const saved = getSavedActionResult(G, resultKey);
  if (!resultKey) return saved;
  const consumed = new Set(G.activeResolution?.consumedSavedActionResults?.[resultKey] ?? []);
  return saved.filter((cardId) => !consumed.has(cardId));
}

export function consumePendingSavedResultPlay(
  G: GameState,
  pendingPlayCard: GameState['pendingPlayCard'],
): void {
  if (!pendingPlayCard?.savedResultKey) return;
  consumeSavedActionResult(G, pendingPlayCard.savedResultKey, pendingPlayCard.cardId);
}

function getNextPlayFields(
  G: GameState,
  pending: NonNullable<GameState['pendingPlayCard']>,
  cardId: string,
  remainingCardIds: string[],
) {
  const { autoPlacement, isRaid, paySelectedCardCost, playerId, validDestinations } = pending;
  if (pending.emptySlotsOnly) {
    return {
      validDestinations: getEmptySlotPlayDestinations(
        G,
        playerId,
        [cardId, ...remainingCardIds],
        autoPlacement,
      ),
      ...(paySelectedCardCost ? { apCostPaid: undefined } : {}),
    };
  }
  if (!autoPlacement || isRaid || !validDestinations) return {};
  const card = findCardById(G, cardId);
  return {
    validDestinations: card
      ? getEffectPlayValidDestinations(G, card, playerId, false, autoPlacement)
      : [],
    ...(paySelectedCardCost ? { apCostPaid: undefined } : {}),
  };
}

export function queueNextPendingSavedResultPlay(
  G: GameState,
  pendingPlayCard: NonNullable<GameState['pendingPlayCard']>,
): boolean {
  const [nextCardId, ...remainingCardIds] = pendingPlayCard.remainingCardIds ?? [];
  if (!nextCardId) return false;

  const nextContainer = findCardContainer(G, nextCardId);
  const nextZone = nextContainer?.zone ?? pendingPlayCard.fromZone;

  G.pendingPlayCard = {
    ...pendingPlayCard,
    ...getNextPlayFields(G, pendingPlayCard, nextCardId, remainingCardIds),
    cardId: nextCardId,
    ...(pendingPlayCard.entryMode === 'playOrRaid' ? { isRaid: false, effectRaid: undefined } : {}),
    ...(pendingPlayCard.entryMode === 'playOrRaid' && nextZone
      ? { fromZone: nextZone, originalSourceZone: nextZone }
      : {}),
    remainingCardIds,
    targetZone: undefined,
    resolutionDecision: createResolutionDecision(),
  };
  return true;
}
