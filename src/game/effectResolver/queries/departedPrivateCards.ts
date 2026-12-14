import type { CardInstance, GameState } from '@core-types';
import type { TriggerContext } from '../types';
import { findCardContainer } from './findCardContainer';

export function getDepartedPrivateCards(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  triggerContext?: TriggerContext,
): CardInstance[] {
  if (!isCanonicalDeparture(triggerContext, sourceCardId, playerId)) return [];
  const previousState = triggerContext.triggeringCardPreviousState;
  const privateIds = previousState.privateUnderCardIds ?? [];
  return privateIds
    .map((cardId) => findPrivateSidelinedCard(G, cardId, playerId))
    .filter((card): card is CardInstance => !!card);
}

function isCanonicalDeparture(
  triggerContext: TriggerContext | undefined,
  sourceCardId: string,
  playerId: string,
): triggerContext is TriggerContext & {
  triggeringCardPreviousState: NonNullable<TriggerContext['triggeringCardPreviousState']>;
} {
  if (!triggerContext) return false;
  const previousZoneIsField =
    triggerContext.previousZone === 'frontLine' || triggerContext.previousZone === 'energyLine';
  return (
    triggerContext.playerId === playerId &&
    triggerContext.triggeringCardId === sourceCardId &&
    triggerContext.destinationZone === 'sidelined' &&
    previousZoneIsField &&
    !!triggerContext.triggeringCardPreviousState
  );
}

function findPrivateSidelinedCard(
  G: GameState,
  cardId: string,
  playerId: string,
): CardInstance | null {
  const container = findCardContainer(G, cardId);
  if (!container || container.zone !== 'sidelined' || container.playerId !== playerId) return null;
  return container.container.find((card) => card.gameCardId === cardId) ?? null;
}
