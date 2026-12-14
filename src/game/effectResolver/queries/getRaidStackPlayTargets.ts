import type { GameState } from '@core-types';
import { isRaidStackPlayTarget, type PlayCardAction } from '../../../types/actions/playCard';
import type { TriggerContext } from '../types';
import { findCardById } from './findCardById';
import { findCardContainer } from './findCardContainer';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { matchesRestrictions } from './matchesRestrictions';

export function getLiveRaidBase(G: GameState, sourceCardId: string) {
  const position = findCardContainer(G, sourceCardId);
  if (position?.zone !== 'frontLine' && position?.zone !== 'energyLine') return undefined;
  const host = findCardById(G, sourceCardId);
  if (!host?.isRaided) return undefined;
  // Stepped Raid flattens its attachments and retains the original base ID.
  return host.cardsUnder?.find((card) => card.gameCardId === host.raidedCard);
}

function getDepartedRaidBase(
  G: GameState,
  sourceCardId: string,
  context?: TriggerContext,
): string | undefined {
  if (!context || context.triggeringCardId !== sourceCardId) return undefined;
  if (context.previousZone !== 'frontLine' && context.previousZone !== 'energyLine')
    return undefined;
  const previous = context.triggeringCardPreviousState;
  if (!previous?.isRaided || !previous.raidBaseCardId) return undefined;
  return isAvailableDepartedBase(G, previous.raidBaseCardId, sourceCardId)
    ? previous.raidBaseCardId
    : undefined;
}

function isAvailableDepartedBase(G: GameState, baseId: string, hostId: string): boolean {
  const location = findCardContainer(G, baseId);
  return !!location && (location.zone === 'sidelined' || location.parentCardId === hostId);
}

export function getRaidStackPlayTargets(
  G: GameState,
  action: PlayCardAction,
  sourceCardId: string,
  playerId: string,
  context = G.activeResolution?.context,
): string[] | undefined {
  const { target } = action;
  if (!isRaidStackPlayTarget(target)) return undefined;
  const cardId =
    target === 'departedRaidBase'
      ? getDepartedRaidBase(G, sourceCardId, context)
      : getLiveRaidBase(G, sourceCardId)?.gameCardId;
  if (!cardId) return [];
  const location = findCardContainer(G, cardId);
  if (!location || location.playerId !== playerId) return [];
  return matchesRaidPlayRestrictions(
    G,
    action,
    cardId,
    location.zone,
    sourceCardId,
    playerId,
    context,
  )
    ? [cardId]
    : [];
}

function matchesRaidPlayRestrictions(
  G: GameState,
  action: PlayCardAction,
  cardId: string,
  zone: string,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  const card = findCardById(G, cardId);
  if (!card) return false;
  const restrictions = getEffectiveRestrictions(G, action, sourceCardId, playerId, context);
  const zones = action.zones?.length ? action.zones : restrictions.zones;
  return (
    (!zones || zones.some((allowed) => allowed === zone)) &&
    matchesRestrictions(card, restrictions, { G, sourceCardId, playerId })
  );
}
