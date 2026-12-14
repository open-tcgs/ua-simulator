import type { GameState } from '@core-types';
import type { CardInstance } from './runtimeCard';
import { findCardContainer, hasDoubleAttack, hasDoubleBlock } from '../effectResolver/queries';
import { commitReadyTransition } from '../effectResolver/mutators/commitReadyTransition';
import { canReadyCard, consumePendingReadySkip } from '../effectResolver/automaticReady';

export function restUnit(card: CardInstance, duration: number = 1) {
  card.restForDuration = (card.restForDuration || 0) + duration;
}

export function resetRest(card: CardInstance) {
  card.restForDuration = 0;
}

export function applyDoubleAttack(G: GameState, card: CardInstance) {
  const attacksThisTurn = G.turnHistory.attackCount[card.gameCardId] || 0;
  const turnPlayerId = G.combatState.attackerId ?? G.turnPlayerId;
  if (hasDoubleAttack(card, G, turnPlayerId) && attacksThisTurn < 2) {
    commitReadyTransition(G, card, 0);
  }
}

export function applyDoubleBlock(G: GameState, card: CardInstance) {
  const blocksThisTurn = G.turnHistory.blockCount[card.gameCardId] || 0;
  const turnPlayerId = G.combatState.attackerId ?? G.turnPlayerId;
  if (blocksThisTurn >= 2 || card.restForDuration <= 0 || !hasDoubleBlock(card, G, turnPlayerId)) {
    return;
  }

  const ownerId = findCardContainer(G, card.gameCardId)?.playerId;
  if (
    ownerId &&
    (consumePendingReadySkip(G, card.gameCardId, ownerId) ||
      !canReadyCard(G, card, ownerId, ownerId))
  ) {
    return;
  }
  commitReadyTransition(G, card, Math.max(0, card.restForDuration - 1));
}

export function newCombatState() {
  return {
    attackerIndex: null,
    blockerIndex: null,
    targetedLife: [],
    lifeToTarget: 0,
    targetedPlayer: '',
    snipeTargetIndex: null,
    attackerId: null,
    attackerZone: 'frontLine' as const,
    attackType: 'life' as const,
    phase: 'ATTACK_DECLARATION' as const,
  };
}
