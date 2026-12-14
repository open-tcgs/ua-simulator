import type { GameState } from '../../../types/gameState/state';
import type { CardInstance } from '../../../types/card/publicTypes';
import { resolveTurnPhase } from '../../turnPhase';
import { findCardContainer } from '../queries';
import { triggerAbilities } from '../logic/triggerAbility/triggerAbilities';

export function commitReadyTransition(
  G: GameState,
  card: CardInstance,
  restForDuration: number,
  cause: { cardId?: string; playerId?: string } = {},
): void {
  const previousRestDuration = card.restForDuration;
  card.restForDuration = restForDuration;
  if (previousRestDuration <= 0 || restForDuration !== 0) return;

  const owner = findCardContainer(G, card.gameCardId);
  if (!owner || (owner.zone !== 'frontLine' && owner.zone !== 'energyLine')) return;
  const phase = resolveTurnPhase(G);
  const turnPlayerId = G.turnPlayerId ?? G.combatState.attackerId ?? owner.playerId;
  G.turnHistory.events.push({
    type: 'cardBecameActive',
    cardId: card.gameCardId,
    playerId: owner.playerId,
    turnPlayerId,
    phase,
    previousRestDuration,
    causeCardId: cause.cardId,
    causePlayerId: cause.playerId,
  });

  triggerAbilities(
    G,
    'onBecameActive',
    {
      playerId: owner.playerId,
      turnPlayerId,
      phase,
      sourceCardId: card.gameCardId,
      triggeringCardId: card.gameCardId,
      causeCardId: cause.cardId,
    },
    undefined,
    [],
    true,
  );
}
