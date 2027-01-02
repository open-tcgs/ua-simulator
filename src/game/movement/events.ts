import { optionalCardDefinition, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import type { MovedToZoneEvent } from '../../types/gameEvent/movedToZone';
import type { SidelinedEvent } from '../../types/gameEvent/sidelined';
import type { GameState } from '../../types/gameState/state';
import type { TurnPhase } from '../../types/primitives/concepts';
import type { ZoneChangeCause } from '../../types/primitives/zoneChangeCause';
import type { CardInstance } from '../atoms/runtimeCard';
import { findCardById } from '../effectResolver/queries/findCardById';
import {
  getEffectiveCardName,
  getRecordedCardAliases,
} from '../effectResolver/queries/getEffectiveCardName';
import { releaseFrontLineReadyLinks } from '../effectResolver/automaticReady';
import { trackMovementEvent } from '../effectResolver/mutators/trackMovementEvent';
import { resolveTurnPhase } from '../turnPhase';
import { isFieldLineZone } from './placement';

export function snapshotCardIdentity(
  G: GameState,
  card: CardInstance,
  ownerId: string,
): NonNullable<SidelinedEvent['cardSnapshot']> {
  return {
    cardNumber: card.cardNumber,
    name: resolveCardDefinition(card).name,
    effectiveName: getEffectiveCardName(G, card, ownerId),
    aliases: getRecordedCardAliases(G, card, ownerId)?.slice(),
    type: resolveCardDefinition(card).type,
  };
}

export function resolveMovementPhase(
  G: GameState,
  from: string,
  to: string,
  cause?: ZoneChangeCause,
): TurnPhase {
  if (
    G.turnPhase === undefined &&
    cause?.category === 'rule' &&
    from !== to &&
    isFieldLineZone(from) &&
    isFieldLineZone(to)
  ) {
    return 'movement';
  }
  return resolveTurnPhase(G);
}

export function recordMovedToZoneEvent(
  G: GameState,
  cardId: string,
  from: string,
  to: string,
  playerId: string,
  zoneChangeCause?: ZoneChangeCause,
  currentBpBeforeMove?: number,
  currentRequiredEnergyBeforeMove?: number,
  hosts?: Pick<MovedToZoneEvent, 'fromHost' | 'toHost'>,
) {
  const cardType = optionalCardDefinition(findCardById(G, cardId))?.type;
  const event: MovedToZoneEvent = {
    type: 'movedToZone',
    cardId,
    from,
    to,
    playerId,
    ...(cardType ? { cardType } : {}),
    ...(G.turnPlayerId ? { turnPlayerId: G.turnPlayerId } : {}),
    phase: resolveMovementPhase(G, from, to, zoneChangeCause),
    zoneChangeCause,
    currentBpBeforeMove,
    currentRequiredEnergyBeforeMove,
    ...hosts,
  };
  G.turnHistory.events.push(event);
  // Both ordinary line moves and simultaneous swaps commit here (Q933).
  if (from === 'frontLine' && to === 'energyLine') releaseFrontLineReadyLinks(G, cardId);
  trackMovementEvent(G, event);
  return event;
}

export function recordSidelinedEvent(
  G: GameState,
  card: CardInstance,
  source: { playerId: string; zone: string },
  sourceCardId?: string,
  zoneChangeCause?: ZoneChangeCause,
  cardSnapshot?: SidelinedEvent['cardSnapshot'],
) {
  G.turnHistory.sidelinedThisTurn = true;
  const event: SidelinedEvent = {
    type: 'sidelined',
    cardId: card.gameCardId,
    playerId: source.playerId,
    from: source.zone,
    cardSnapshot,
    sourceCardId,
    zoneChangeCause,
  };
  G.turnHistory.events.push(event);
}
