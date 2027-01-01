import {
  ActiveResolution,
  DeckWindowState,
  EffectAction,
  GameState,
  TopDeckDeckOwner,
} from '@core-types';

/** Resolves a declarative deck owner when a window is opened. */
export function resolveDeckWindowOwnerId(
  G: GameState,
  resolverPlayerId: string,
  deckOwner: TopDeckDeckOwner | undefined,
): string {
  if (deckOwner !== 'opponent') {
    return resolverPlayerId;
  }

  return resolverPlayerId === G.playerId
    ? (G.playerTwoId ?? resolverPlayerId)
    : (G.playerId ?? resolverPlayerId);
}

/**
 * Reads persisted ownership rather than treating the input submitter as a card
 * owner. The fallback preserves snapshots produced before deckOwnerId existed.
 */
export function getDeckWindowOwnerId(
  deckWindow: DeckWindowState,
  resolverPlayerId: string,
): string {
  return deckWindow.deckOwnerId ?? resolverPlayerId;
}

/** Returns the player allowed to submit the current deck-window decision. */
export function getDeckWindowDecisionOwnerId(
  G: GameState,
  resolverPlayerId: string,
  active: ActiveResolution | undefined = G.activeResolution,
): string {
  const action = getCurrentAction(active);
  const lookId = getCurrentDeckWindowId(active);
  const deckWindow = lookId ? active?.deckWindows?.[lookId] : undefined;
  if (!deckWindow) return resolverPlayerId;
  if (deckWindow.privateViewerId) return deckWindow.privateViewerId;
  const owner = getDeckWindowOwnerId(deckWindow, resolverPlayerId);
  if (opponentSelects(deckWindow, action)) return resolveDeckWindowOwnerId(G, owner, 'opponent');
  return isDeckOwnerDecision(action) ? owner : resolverPlayerId;
}

function opponentSelects(window: DeckWindowState, action?: EffectAction): boolean {
  return (
    window.visibility === 'reveal' &&
    action?.type === 'moveLookedCards' &&
    action.decisionOwner === 'opponentOfDeckOwner'
  );
}

/** A prompt can refer to an earlier window after another look has opened. */
export function getCurrentDeckWindowId(active: ActiveResolution | undefined): string | undefined {
  const action = getCurrentAction(active);
  return action ? getLookId(action) : active?.activeDeckWindowId;
}

function getCurrentAction(active: ActiveResolution | undefined): EffectAction | undefined {
  return active?.ability?.actions?.[active.actionIndex ?? 0];
}

function isDeckOwnerDecision(action: EffectAction | undefined): action is EffectAction {
  return !!action && 'decisionOwner' in action && action.decisionOwner === 'deckOwner';
}

function getLookId(action: EffectAction): string | undefined {
  return 'lookId' in action ? action.lookId : undefined;
}
