import type { Field } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';
import type { UnderCardMovement } from '../../types/gameEvent/underCardMovement';
import type { CardInstance } from '../atoms/runtimeCard';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import type { ResolverContext, TriggerContext } from '../effectResolver/types';
import { snapshotCardIdentity } from './events';
import { isFieldLineZone } from './placement';

export type FormerUnderCardHost = Pick<
  UnderCardMovement,
  'hostCardId' | 'hostOwnerId' | 'hostZone' | 'hostCardSnapshot'
>;

export function captureFormerUnderCardHost(
  G: GameState,
  card: CardInstance,
  ownerId: string,
  zone: string,
): FormerUnderCardHost {
  return {
    hostCardId: card.gameCardId,
    hostOwnerId: ownerId,
    hostZone: zone,
    hostCardSnapshot: isFieldLineZone(zone) ? snapshotCardIdentity(G, card, ownerId) : undefined,
  };
}

export function captureUnderCardDeparture(
  G: GameState,
  field: Field,
  card: CardInstance,
  host: FormerUnderCardHost,
  to: string,
): UnderCardMovement {
  return {
    ...host,
    cardId: card.gameCardId,
    previousVisibility: card.visibility ?? 'public',
    from: 'under',
    to,
    destinationOwnerId: field === G.playerTwoField ? (G.playerTwoId ?? '1') : (G.playerId ?? '0'),
  };
}

export function triggerUnderCardSideline(
  G: GameState,
  context: TriggerContext,
  ctx?: ResolverContext,
): void {
  const movement = context.underCardMovement;
  if (movement?.to !== 'sidelined') return;
  triggerAbilities(
    G,
    'onSidelined',
    {
      ...context,
      playerId: movement.destinationOwnerId,
      turnPlayerId: getTurnPlayerId(G, ctx?.triggerContext) ?? G.turnPlayerId,
      previousPlayerId: movement.hostOwnerId,
      previousZone: movement.from,
      destinationZone: movement.to,
      triggeringCardId: movement.cardId,
    },
    ctx,
    [],
    true,
  );
}
