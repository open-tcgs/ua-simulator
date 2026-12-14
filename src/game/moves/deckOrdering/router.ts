import { ActiveResolution, EffectAction, GameState, INVALID_MOVE } from '@core-types';
import {
  cleanupResolution,
  finalizeDeckWindowPlacement,
} from '../../effectResolver/deckWindow/placement';
import { continueAfterPendingPlaySelection } from '../../effectResolver/deckWindow/pendingPlay';
import { canUseHeldLookedCard } from '../../effectResolver/deckWindow/canUseHeldLookedCard';
import { moveCard } from '../../effectResolver/mutators/moveCard';
import { stageLookedCardForPlay } from '../../actions/playLookedCards';
import { getDeckWindowOwnerId } from '../../effectResolver/deckWindow/ownership';
import { getPlayerField } from '../../effectResolver/queries/getPlayerField';
import {
  handleChooseLookedCardsDestinationStep,
  handleMoveLookedCardsStep,
  handlePlaceRemainingLookedCardsStep,
  handlePlayLookedCardsStep,
} from './selection';
import { OrderCardsArgs, OrderCardsResult, ResolveLookedCardPlayArgs } from './types';

export function resolveOrderCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  args: OrderCardsArgs,
): OrderCardsResult {
  const currentAction = active.ability!.actions![active.actionIndex || 0];

  if (currentAction.type === 'moveLookedCards') {
    return resolveMoveLookedCardsStep(G, playerId, active, currentAction, args);
  }

  if (currentAction.type === 'playLookedCards') {
    return resolvePlayLookedCardsStep(G, playerId, active, currentAction, args);
  }

  if (currentAction.type === 'placeRemainingLookedCards') {
    if (isForgedRandomPick(active, currentAction, args)) return INVALID_MOVE;
    return resolvePlaceRemainingStep(G, playerId, active, currentAction, args.order);
  }

  if (currentAction.type === 'chooseLookedCardsDestination') {
    return resolveDestinationChoiceStep(G, playerId, active, currentAction, args);
  }

  return INVALID_MOVE;
}

function isForgedRandomPick(
  active: ActiveResolution,
  action: Extract<EffectAction, { type: 'placeRemainingLookedCards' }>,
  args: OrderCardsArgs,
) {
  if (!active.deckWindows?.[action.lookId]?.randomChooserId) return false;
  return Boolean(
    args.selectedIds?.length ||
    args.destinationChoice ||
    args.splitOrder ||
    args.position !== action.destination,
  );
}

export function resolveLookedCardPlayStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  args: ResolveLookedCardPlayArgs,
): OrderCardsResult {
  if (args.disposition) {
    return resolveHeldLookedCardDisposition(G, playerId, active, args);
  }
  const currentAction = getCurrentLookedCardPlayAction(active, args);
  if (currentAction === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  const selectedIds = getLookedCardPlaySelection(args);
  const playResult = handlePlayLookedCardsStep(
    G,
    playerId,
    active,
    currentAction,
    selectedIds,
    args.placement,
    args.playMode,
  );
  if (playResult === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = playResult.selectionCount;
  active.actionIndex = (active.actionIndex || 0) + 1;

  return resolveOptionalRemainderPlacement(G, playerId, active, args.lookId, args, playResult);
}

function resolveHeldLookedCardDisposition(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  args: ResolveLookedCardPlayArgs,
): OrderCardsResult {
  const selection = getHeldLookedCardSelection(active, args);
  if (!selection) return INVALID_MOVE;
  const { deckWindow, heldCard, heldActionIndex } = selection;
  const deckOwnerId = getDeckWindowOwnerId(deckWindow, playerId);

  if (args.disposition === 'hand') {
    return takeHeldLookedCard(G, playerId, deckOwnerId, active, selection);
  }

  const action = active.ability?.actions?.[heldActionIndex];
  if (
    args.disposition !== 'play' ||
    action?.type !== 'playLookedCards' ||
    !canUseHeldLookedCard(G, heldCard, deckOwnerId, action)
  ) {
    return INVALID_MOVE;
  }
  stageLookedCardForPlay(G, active, deckOwnerId, heldCard, action, undefined, false, 'resolution');
  finishHeldSelection(active, deckWindow, heldActionIndex);
  return continueAfterPendingPlaySelection(G, playerId, active, 1) ?? { selectionCount: 1 };
}

function getHeldLookedCardSelection(active: ActiveResolution, args: ResolveLookedCardPlayArgs) {
  const deckWindow = active.deckWindows?.[args.lookId];
  const heldCardId = deckWindow?.heldCardId;
  const heldActionIndex = deckWindow?.heldActionIndex;
  if (
    !deckWindow ||
    !heldCardId ||
    args.selectedCardId !== heldCardId ||
    heldActionIndex === undefined ||
    active.actionIndex !== heldActionIndex
  ) {
    return undefined;
  }
  const heldCard = deckWindow.selectedCards.find((card) => card.gameCardId === heldCardId);
  return heldCard ? { deckWindow, heldCard, heldActionIndex } : undefined;
}

function takeHeldLookedCard(
  G: GameState,
  playerId: string,
  deckOwnerId: string,
  active: ActiveResolution,
  selection: NonNullable<ReturnType<typeof getHeldLookedCardSelection>>,
): OrderCardsResult {
  const { deckWindow, heldCard, heldActionIndex } = selection;
  const cardId = heldCard.gameCardId;
  moveCard(G, cardId, 'hand', active.sourceCardId, undefined, 'ability');
  if (!getPlayerField(G, deckOwnerId).hand.some((card) => card.gameCardId === cardId)) {
    return INVALID_MOVE;
  }
  finishHeldSelection(active, deckWindow, heldActionIndex);
  cleanupResolution(G, playerId);
  return { selectionCount: 1 };
}

function finishHeldSelection(
  active: ActiveResolution,
  deckWindow: NonNullable<ActiveResolution['deckWindows']>[string],
  heldActionIndex: number,
) {
  deckWindow.heldCardId = undefined;
  deckWindow.heldActionIndex = undefined;
  deckWindow.isComplete = true;
  active.actionIndex = heldActionIndex + 2;
}

function resolveMoveLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: Extract<EffectAction, { type: 'moveLookedCards' }>,
  args: OrderCardsArgs,
): OrderCardsResult {
  const result = handleMoveLookedCardsStep(
    G,
    playerId,
    active,
    currentAction,
    args.selectedIds ?? [],
    args.order,
  );
  if (result === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = result.selectionCount;
  active.actionIndex = (active.actionIndex || 0) + 1;

  // Top/bottom selections are stored as ordered buckets so a following
  // placeRemainingLookedCards action can combine both buckets atomically. If
  // this selection exhausted the window and no such remainder action follows,
  // finalize the selected bucket now instead of dropping it at cleanup.
  return finalizeTerminalOrderedSelection(G, playerId, active, currentAction) ?? result;
}

function finalizeTerminalOrderedSelection(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  action: Extract<EffectAction, { type: 'moveLookedCards' }>,
): OrderCardsResult | undefined {
  if (!shouldFinalizeTerminalOrderedSelection(active, action)) return undefined;

  return finalizeDeckWindowPlacement(G, playerId, active, action.lookId, {
    bucket: 'remaining',
    destination: 'top',
    cards: [],
    orderMode: 'keep',
  });
}

function shouldFinalizeTerminalOrderedSelection(
  active: ActiveResolution,
  action: Extract<EffectAction, { type: 'moveLookedCards' }>,
): boolean {
  const deckWindow = active.deckWindows?.[action.lookId];
  if (!deckWindow || deckWindow.cards.length > 0) return false;

  const nextAction = active.ability?.actions?.[active.actionIndex || 0];
  return (
    !hasPendingDeckWindowPlacement(nextAction, action.lookId) &&
    (action.destination === 'top' || action.destination === 'bottom')
  );
}

function hasPendingDeckWindowPlacement(action: EffectAction | undefined, lookId: string): boolean {
  return (
    action?.type === 'placeRemainingLookedCards' ||
    (action?.type === 'chooseLookedCardsDestination' &&
      action.selectedOnly === true &&
      action.lookId === lookId)
  );
}

function resolvePlaceRemainingStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  order: string[],
): OrderCardsResult {
  const result = handlePlaceRemainingLookedCardsStep(G, playerId, active, currentAction, order);
  if (result === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = result.selectionCount;
  return result;
}

function resolvePlayLookedCardsStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  args: OrderCardsArgs,
): OrderCardsResult {
  if (currentAction.type !== 'playLookedCards') return INVALID_MOVE;
  const window = active.deckWindows?.[currentAction.lookId];
  if (window?.heldCardId) return INVALID_MOVE;
  const result = handlePlayLookedCardsStep(
    G,
    playerId,
    active,
    currentAction,
    args.selectedIds ?? [],
  );
  if (result === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = result.selectionCount;
  active.actionIndex = (active.actionIndex || 0) + 1;
  return finalizeEmptyHeldRemainder(G, playerId, active, currentAction.lookId) ?? result;
}

function finalizeEmptyHeldRemainder(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  lookId: string,
): OrderCardsResult | undefined {
  const window = active.deckWindows?.[lookId];
  const nextAction = active.ability?.actions[active.actionIndex ?? 0];
  if (
    window?.heldCardId &&
    window.cards.length === 0 &&
    nextAction?.type === 'placeRemainingLookedCards' &&
    nextAction.lookId === lookId
  ) {
    return handlePlaceRemainingLookedCardsStep(G, playerId, active, nextAction, []);
  }
}

function getCurrentLookedCardPlayAction(
  active: ActiveResolution,
  args: ResolveLookedCardPlayArgs,
): EffectAction | typeof INVALID_MOVE {
  const currentAction = active.ability!.actions![active.actionIndex || 0];
  if (currentAction.type !== 'playLookedCards' || !currentAction.lookId) {
    return INVALID_MOVE;
  }

  if (currentAction.lookId !== args.lookId) {
    return INVALID_MOVE;
  }
  if (currentAction.holdForDisposition) return INVALID_MOVE;

  if (hasInvalidLookedCardPlayArgs(args)) {
    return INVALID_MOVE;
  }

  return currentAction;
}

function hasInvalidLookedCardPlayArgs(args: ResolveLookedCardPlayArgs): boolean {
  const hasSelection = !!args.selectedCardId;
  const hasPlacement = !!args.placement;
  const isRaid = args.playMode === 'raid';
  return (
    (hasSelection && !hasPlacement && !isRaid) ||
    (!hasSelection && (hasPlacement || isRaid)) ||
    (isRaid && hasPlacement)
  );
}

function getLookedCardPlaySelection(args: ResolveLookedCardPlayArgs): string[] {
  return args.selectedCardId ? [args.selectedCardId] : [];
}

function resolveOptionalRemainderPlacement(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  lookId: string,
  args: ResolveLookedCardPlayArgs,
  playResult: { selectionCount: number },
): OrderCardsResult {
  const nextAction = active.ability!.actions![active.actionIndex || 0];
  if (nextAction?.type !== 'placeRemainingLookedCards' || nextAction.lookId !== lookId) {
    if (nextAction) {
      return playResult;
    }

    const pendingPlayResult = continueAfterPendingPlaySelection(
      G,
      playerId,
      active,
      playResult.selectionCount,
    );
    if (pendingPlayResult) {
      return pendingPlayResult;
    }

    cleanupResolution(G, playerId);
    return playResult;
  }

  const remainderResult = handlePlaceRemainingLookedCardsStep(
    G,
    playerId,
    active,
    nextAction,
    args.remainderOrder ?? [],
  );
  if (remainderResult === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = remainderResult.selectionCount;
  return remainderResult;
}

function resolveDestinationChoiceStep(
  G: GameState,
  playerId: string,
  active: ActiveResolution,
  currentAction: EffectAction,
  args: OrderCardsArgs,
): OrderCardsResult {
  const result = handleChooseLookedCardsDestinationStep(
    G,
    playerId,
    active,
    currentAction,
    args.order,
    args.position,
    args.destinationChoice,
  );
  if (result === INVALID_MOVE) {
    return INVALID_MOVE;
  }

  active.lastActionResultCount = result.selectionCount;
  return result;
}
