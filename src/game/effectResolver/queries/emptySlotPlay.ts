import type { CardInstance } from '@core-types';
import type { EffectAction } from '../../../types/actions/publicTypes';
import type { PendingPlayCard } from '../../../types/gameState/resolution/pendingPlayCard';
import type { GameState } from '../../../types/gameState/state';
import { getEffectPlayValidDestinations } from './checkPlayRestrictions';
import { createOrdinaryPlayedCardEvent } from '../mutators/playedCardHistory';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getPlayedAsTypes } from './getPlayedAsTypes';
import {
  getFrontLineLimit,
  projectFieldPlayEntry,
  projectFieldPlayHistory,
} from './getFrontLineLimit';
import { getPlayerField } from './getPlayerField';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getPlayEntryRestDuration, matchesPlayEntryGrant } from './getPlayEntryRestDuration';

type FieldLine = 'frontLine' | 'energyLine';
type EntryState = Pick<
  PendingPlayCard,
  'resting' | 'playStateByLine' | 'zoneChangeCause' | 'originalSourceZone'
>;

function projectEmptySlotPlay(
  G: GameState,
  playerId: string,
  card: CardInstance,
  line: FieldLine,
  entry: EntryState,
): GameState | undefined {
  const sourceZone = findCardContainer(G, card.gameCardId)?.zone ?? 'hand';
  const rest = getPlayEntryRestDuration(G, card, playerId, line, sourceZone, {
    restForDuration: entry.resting ? 1 : 0,
    playStateByLine: entry.playStateByLine,
    playMode: 'effect',
  });
  const grants = G.fieldEffects.filter((effect) => matchesPlayEntryGrant(effect, card, playerId));
  const projected = projectFieldPlayEntry(
    G,
    playerId,
    card.gameCardId,
    line,
    grants.length ? 0 : rest,
    grants.filter((effect) => effect.uses === 1),
  );
  const limit = line === 'frontLine' ? getFrontLineLimit(projected, playerId) : 4;
  const cards = getPlayerField(projected, playerId)[line];
  if (cards.length > limit) return undefined;
  const entered = cards.find((candidate) => candidate.gameCardId === card.gameCardId);
  if (!entered) return projected;
  return projectOrdinaryPlayHistory(G, projected, card, entered, playerId, line, sourceZone, entry);
}

function projectOrdinaryPlayHistory(
  G: GameState,
  projected: GameState,
  card: CardInstance,
  entered: CardInstance,
  playerId: string,
  line: FieldLine,
  sourceZone: string,
  entry: EntryState,
): GameState {
  const playedAsTypes = getPlayedAsTypes(G, card, playerId);
  return projectFieldPlayHistory(
    projected,
    createOrdinaryPlayedCardEvent(projected, entered, {
      playerId,
      zone: line,
      originalSourceZone: entry.originalSourceZone ?? sourceZone,
      handUse: false,
      apCostPaid: 0,
      ...(playedAsTypes && { playedAsTypes }),
      ...(entry.zoneChangeCause && { provenance: entry.zoneChangeCause }),
    }),
  );
}

/** Each offered line leaves a legal placement for every remaining card in order. */
export function getEmptySlotPlayDestinations(
  G: GameState,
  playerId: string,
  [cardId, ...remaining]: readonly string[],
  entry: EntryState,
  fixedLine?: FieldLine,
): FieldLine[] {
  const card = cardId && findCardById(G, cardId);
  if (!card) return [];
  return getEffectPlayValidDestinations(G, card, playerId, false, fixedLine).filter((line) => {
    const projected = projectEmptySlotPlay(G, playerId, card, line, entry);
    return (
      !!projected &&
      (!remaining.length ||
        getEmptySlotPlayDestinations(projected, playerId, remaining, entry, fixedLine).length > 0)
    );
  });
}

export function canPlaySelectedCardsInEmptySlots(
  G: GameState,
  action: EffectAction,
  playerId: string,
  cardIds: readonly string[],
): boolean {
  if (!cardIds.length) return true;
  const destinations = getEmptySlotSelectionDestinations(G, action, playerId, cardIds);
  return destinations === undefined || destinations.length > 0;
}

/** Undefined means the effect uses ordinary placement rules. */
export function getEmptySlotSelectionDestinations(
  G: GameState,
  action: EffectAction | undefined,
  playerId: string,
  cardIds: readonly string[],
): FieldLine[] | undefined {
  if (action?.type !== 'playCard' || !action.emptySlotsOnly) return undefined;
  const destination = action.destinationZone;
  const active = G.activeResolution;
  const value = active?.sourceCardId
    ? getEffectiveActionValue(
        G,
        action,
        active.sourceCardId,
        active.playerId ?? playerId,
        active.context,
      )
    : action.playState;
  return getEmptySlotPlayDestinations(
    G,
    playerId,
    cardIds,
    { resting: value === 'resting', playStateByLine: action.playStateByLine },
    destination === 'frontLine' || destination === 'energyLine' ? destination : undefined,
  );
}

export function getPendingEmptySlotPlayDestinations(
  G: GameState,
  pending: PendingPlayCard | undefined,
): FieldLine[] | undefined {
  if (!pending?.emptySlotsOnly) return undefined;
  let projected = G;
  for (const { cardId, line } of pending.stagedHandPlays ?? []) {
    const card = getPlayerField(projected, pending.playerId).hand.find(
      (card) => card.gameCardId === cardId,
    );
    if (
      !card ||
      !getEffectPlayValidDestinations(projected, card, pending.playerId, false, line).length
    )
      return [];
    const next = projectEmptySlotPlay(projected, pending.playerId, card, line, pending);
    if (!next) return [];
    projected = next;
  }
  return getEmptySlotPlayDestinations(
    projected,
    pending.playerId,
    [pending.cardId, ...(pending.remainingCardIds ?? [])],
    pending,
    pending.autoPlacement,
  );
}
