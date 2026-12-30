import type { GameState } from '../types/gameState';
import type { PendingGameEnd } from '../types/gameState';
import { getPlayerField } from './effectResolver/queries/getPlayerField';

/** Records the rules-level loss that occurs when the normal Start-phase draw finds an empty deck. */
export function recordDeckDepletionLoss(G: GameState, playerId: string): void {
  if (G.pendingGameEnd) return;
  const players = [G.playerId, G.playerTwoId].filter(
    (candidate): candidate is string => !!candidate,
  );
  const winner =
    players.find((candidate) => candidate !== playerId) ?? (playerId === '0' ? '1' : '0');
  G.pendingGameEnd = { winner, reason: 'deckDepleted' };
}

/** A move boundary can pause an ability between taking the last Life and refilling it.
 * Only the current action and later actions on the chosen branch can refill it. */
function isResolvingLifeMove(G: GameState, playerId: string): boolean {
  const active = G.activeResolution;
  const pending = G.pendingAbilities[0];
  return (
    active?.phase === 'ITERATING_ACTIONS' &&
    active.playerId === playerId &&
    active.lastMovedCardSourceZone === 'life' &&
    pending?.playerId === playerId &&
    pending.sourceCardId === active.sourceCardId &&
    pending.ability.id === active.ability?.id &&
    pending.ability.actions.slice(active.actionIndex).some((action) => {
      if (action.type === 'draw')
        return action.destinationZone === 'life' && (action.targetPlayer ?? 'self') === 'self';
      return (
        action.type === 'moveToZone' &&
        action.destinationZone === 'life' &&
        (action.target === 'self' ||
          (action.target === 'choice' && (action.restrictions?.targetField ?? 'self') === 'self'))
      );
    })
  );
}

export function hasDepletedLife(G: GameState, playerId: string): boolean {
  return (
    getPlayerField(G, playerId).life.length + getHeldLifeWindowCount(G, playerId) === 0 &&
    !isResolvingLifeMove(G, playerId)
  );
}

export function getGameEndState(G: GameState, playOrder: string[]): PendingGameEnd | false {
  if (G.pendingGameEnd) {
    return G.pendingGameEnd;
  }

  const hasUnresolvedLifeTrigger = (playerId: string) =>
    G.pendingAbilities.some((p) => p.playerId === playerId && p.ability.timing === 'onTrigger') ||
    G.triggerBuffer.some((p) => p.playerId === playerId && p.ability.timing === 'onTrigger') ||
    (G.activeResolution?.playerId === playerId &&
      G.activeResolution?.ability?.timing === 'onTrigger') ||
    (G.lifeTriggerWindows?.some((window) => {
      if (window.damagedPlayerId !== playerId) return false;
      if (window.unresolvedGroups.length > 0) return true;
      if (window.currentGroupId) {
        return (
          G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0 || Boolean(G.activeResolution)
        );
      }
      return false;
    }) ??
      false);

  const losses = playOrder.map((playerId) => ({
    playerId,
    lost:
      hasDepletedLife(G, playerId) &&
      !hasUnresolvedLifeTrigger(playerId) &&
      !(
        G.combatState.targetedPlayer === playerId &&
        G.combatState.impactFollowUp?.phase === 'afterImpact'
      ),
  }));

  const loser = losses.find((loss) => loss.lost);
  if (!loser) {
    return false;
  }

  return {
    winner: playOrder.find((playerId) => playerId !== loser.playerId) ?? loser.playerId,
    reason: 'lifeDepleted',
  };
}

/**
 * Cards spliced from life into an open private look window are still alive:
 * holding a full-life window open must not report a life-depletion loss.
 * Scoped to active (non-completed) life-source windows only; requires an explicit deckOwnerId.
 */
function getHeldLifeWindowCount(G: GameState, playerId: string): number {
  const windows = G.activeResolution?.deckWindows ?? {};
  return Object.values(windows)
    .filter(
      (window) =>
        window.sourceZone === 'life' && !window.isComplete && window.deckOwnerId === playerId,
    )
    .reduce((total, window) => total + window.cards.length + window.selectedCards.length, 0);
}
