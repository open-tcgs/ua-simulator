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
  const deckWindow = getDeckOwnerDecisionWindow(active);
  if (!deckWindow) {
    return resolverPlayerId;
  }

  return getDeckWindowOwnerId(deckWindow, resolverPlayerId);
}

function getDeckOwnerDecisionWindow(
  active: ActiveResolution | undefined,
): DeckWindowState | undefined {
  const action = getCurrentAction(active);
  if (!isDeckOwnerDecision(action)) {
    return undefined;
  }

  const lookId = getLookId(action);
  return lookId ? active?.deckWindows?.[lookId] : undefined;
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
