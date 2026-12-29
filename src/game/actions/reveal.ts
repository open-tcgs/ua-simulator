import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { moveTargetCards } from './moveToZone';
import { nanoid } from 'nanoid';
import type { ActionZones } from '../../types/primitives/concepts';
import { getRevealedRequiredEnergyProfiles } from '../effectResolver/queries/getRevealedRequiredEnergyProfiles';
import { GameState, RevealAction, CardInstance } from '@core-types';
import {
  getEffectiveCount,
  getPlayerField,
  getPower,
  getEffectiveRequiredEnergy,
  getEffectiveCardName,
  getValidTargetsForAction,
  resolveTargetIds,
} from '../effectResolver/queries';
import type { RevealCardSnapshot } from '../../types/gameEvent/reveal';
import { getPrintedRaidSnapshot } from '@engine/utils';
import { getSourceCard, getSourceCardId } from './sourceCard';
import { ResolverContext, ResolutionResult } from '../effectResolver/types';
import {
  extractChosenCardsFromSource,
  prepareCardsForReveal,
  resolveRevealCards,
  restoreRevealCards,
  shouldPersistRevealInSource,
} from '../movement/reveals';
import type { RevealResolution } from '../movement/reveals';
import { setSavedActionResult } from './saveActionResult';
import { queuePublicRevealAbilities } from '../effectResolver/logic/queuePublicRevealAbilities';
import { getDepartedPrivateCards } from '../effectResolver/queries/departedPrivateCards';
import { recordUnderCardReveal } from './underCardReveal';
import { clearRevealedWindowHandEntries } from '../movement/cardStorage';

type RevealExecutionContext = {
  sourceZone: string;
  destinationZone?: string;
  sourceCard: CardInstance | null;
  resolvedSourceCardId: string;
  requestedCount: number;
};

function getOpponentPlayerId(G: GameState, playerId: string): string {
  if (!G.playerId) {
    return playerId === '0' ? '1' : '0';
  }
  return playerId === G.playerId ? (G.playerId === '0' ? '1' : '0') : G.playerId;
}

function getRevealOwnerId(G: GameState, action: RevealAction, playerId: string): string {
  if (action.restrictions?.targetField === 'opponent') {
    return getOpponentPlayerId(G, playerId);
  }
  return playerId;
}

function getSourceZoneCount(
  G: GameState,
  sourceZone: string,
  sourceCard: CardInstance | null,
  playerId: string,
): number {
  const field = getPlayerField(G, playerId);
  switch (sourceZone) {
    case 'deck':
      return field.deck.length;
    case 'life':
      return field.life.length;
    case 'hand':
      return field.hand.length;
    case 'under':
      return sourceCard?.cardsUnder?.length ?? 0;
    default:
      return 0;
  }
}

function saveRevealResult(G: GameState, action: RevealAction, revealResolution: RevealResolution) {
  if (!action.saveResultAs) return;
  setSavedActionResult(
    G,
    action.saveResultAs,
    revealResolution.cards.map((card) => card.gameCardId),
  );
}

function shouldUpdateLastMovedCardFromReveal(
  sourceZone: string,
  destinationZone?: string,
): boolean {
  return !(sourceZone === 'deck' && destinationZone === 'deck');
}

function createRevealCardSnapshot(
  G: GameState,
  card: CardInstance,
  playerId: string,
): RevealCardSnapshot {
  return {
    cardNumber: card.cardNumber,
    name: resolveCardDefinition(card).name,
    effectiveName: getEffectiveCardName(G, card, playerId),
    baseBp: resolveCardDefinition(card).power ?? undefined,
    effectiveBp: typeof resolveCardDefinition(card).power === 'number' ? getPower(card, G, playerId) : undefined,
    baseRequiredEnergy: resolveCardDefinition(card).requiredEnergy,
    effectiveRequiredEnergy: getEffectiveRequiredEnergy(G, card, playerId),
    apCost: resolveCardDefinition(card).apCost,
    type: resolveCardDefinition(card).type,
    color: resolveCardDefinition(card).color,
    intrinsicColorIdentity: resolveCardDefinition(card).intrinsicColorIdentity,
    affinities: resolveCardDefinition(card).affinities,
    ...getPrintedRaidSnapshot(resolveCardDefinition(card)),
  };
}

function recordReveals(
  G: GameState,
  cards: CardInstance[],
  sourceZone: string,
  destinationZone: string | undefined,
  sourceCardId: string,
  revealedPlayerId: string,
  resolvingPlayerId: string,
  context?: ResolverContext,
) {
  if (sourceZone === 'hand') {
    clearRevealedWindowHandEntries(
      getPlayerField(G, revealedPlayerId).hand,
      cards.map((card) => card.gameCardId),
    );
  }
  const batchId = (G.publicRevealBatchSequence = (G.publicRevealBatchSequence ?? 0) + 1);
  if (!G.activeResolution) {
    G.activeResolution = {
      playerId: resolvingPlayerId,
      sourceCardId,
      context: context?.triggerContext,
    };
  }

  const lastRevealed = cards[0];
  if (lastRevealed && shouldUpdateLastMovedCardFromReveal(sourceZone, destinationZone)) {
    recordRevealedReference(
      G,
      lastRevealed,
      sourceZone,
      revealedPlayerId,
      resolvingPlayerId,
      batchId,
    );
  }
  recordRevealEvents(
    G,
    cards,
    sourceZone,
    destinationZone,
    sourceCardId,
    revealedPlayerId,
    batchId,
    resolvingPlayerId,
    context,
  );
}

function recordRevealedReference(
  G: GameState,
  card: CardInstance,
  sourceZone: string,
  ownerId: string,
  controllerId: string,
  batchId: number,
): void {
  const active = G.activeResolution;
  if (!active) return;
  active.lastMovedCardId = card.gameCardId;
  active.lastRevealedCardReference = {
    cardId: card.gameCardId,
    batchId,
    ownerId,
    sourceZone,
    sourcePlayerId: controllerId,
    requiredEnergyProfiles: getRevealedRequiredEnergyProfiles(
      G,
      card,
      sourceZone,
      ownerId,
      controllerId,
    ),
  };
  active.lastMovedCardSourceZone = sourceZone;
  active.lastMovedCardSourceVisibility = undefined;
  active.lastMovedCardCurrentBp = undefined;
  active.lastMovedCardCurrentRequiredEnergy = undefined;
}

function getDirectDeckReveal(card: CardInstance, sourceZone: string, batchId: number) {
  if (sourceZone !== 'deck') return undefined;
  return {
    lookId: `direct-reveal:${batchId}`,
    card: { cardNumber: card.cardNumber, name: resolveCardDefinition(card).name, imageSrc: resolveCardDefinition(card).imageSrc },
  };
}

function recordRevealEvents(
  G: GameState,
  cards: CardInstance[],
  sourceZone: string,
  destinationZone: string | undefined,
  sourceCardId: string,
  playerId: string,
  batchId: number,
  controllerId: string,
  context?: ResolverContext,
): void {
  cards.forEach((card) => {
    const cardSnapshot = createRevealCardSnapshot(G, card, playerId);
    const deckWindow = getDirectDeckReveal(card, sourceZone, batchId);
    G.turnHistory.events.push({
      type: 'reveal',
      cardId: card.gameCardId,
      playerId,
      batchId,
      sourceCardId,
      from: sourceZone,
      ...(destinationZone ? { to: destinationZone } : {}),
      ...(deckWindow ? { deckWindow } : {}),
      cardSnapshot,
    });

    const revealRecord = {
      cardId: card.gameCardId,
      playerId,
      timestamp: Date.now(),
      batchId,
      sourceCardId,
    };
    G.lastPublicReveal = revealRecord;
    (G.publicReveals ??= []).push(revealRecord);
  });
  if (sourceZone !== 'hand') {
    queueRecordedRevealAbilities(
      G,
      cards,
      playerId,
      sourceCardId,
      controllerId,
      batchId,
      sourceZone,
      destinationZone,
      context,
    );
  }
}

function queueRecordedRevealAbilities(
  G: GameState,
  cards: CardInstance[],
  playerId: string,
  sourceCardId: string,
  sourcePlayerId: string,
  batchId: number,
  sourceZone: string,
  destinationZone: string | undefined,
  context?: ResolverContext,
): void {
  queuePublicRevealAbilities(G, cards, {
    playerId,
    turnPlayerId: context?.triggerContext?.turnPlayerId,
    sourceCardId,
    sourcePlayerId,
    batchId,
    from: sourceZone,
    to: destinationZone,
    context,
  });
}

function resolveRequestedCount(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  sourceZone: string,
  sourceCard: CardInstance | null,
  revealOwnerId: string,
): number {
  const effectiveCount = getEffectiveCount(G, action, sourceCardId, playerId);
  if (effectiveCount === 'all') {
    return getSourceZoneCount(G, sourceZone, sourceCard, revealOwnerId);
  }
  return effectiveCount ?? 1;
}

function isCrossZoneReveal(
  sourceZone: string,
  destinationZone?: string,
): destinationZone is string {
  return !!destinationZone && destinationZone !== 'none' && destinationZone !== sourceZone;
}

function finalizeReveal(
  G: GameState,
  sourceZone: string,
  destinationZone: string | undefined,
  sourceCard: CardInstance | null,
  resolvedSourceCardId: string,
  revealResolution: RevealResolution,
  faceUpTopCard: boolean,
  context?: ResolverContext,
): ResolutionResult | void {
  if (isCrossZoneReveal(sourceZone, destinationZone)) {
    const targetIds = revealResolution.cards.map((card) => card.gameCardId);
    const result = moveTargetCards(G, targetIds, {
      targetZone: destinationZone as ActionZones,
      sourceCardId: resolvedSourceCardId,
      playerId: context?.resolvingPlayerId ?? revealResolution.ownerId,
      context,
      moveLocation: 'top',
      faceUpTopCard,
      movementBatchId: nanoid(8),
      isAreaEffect: true,
      resultCount: revealResolution.cards.length,
    });
    return typeof result === 'number' ? undefined : result;
  }

  restoreRevealCards(G, revealResolution, sourceZone, destinationZone, sourceCard, faceUpTopCard);
}

function buildRevealExecutionContext(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
): RevealExecutionContext {
  const sourceZone = action.sourceZone || 'deck';
  const destinationZone = action.destinationZone;
  const revealOwnerId = getRevealOwnerId(G, action, playerId);
  const sourceCard = getSourceCard(G, sourceCardId);
  const resolvedSourceCardId = sourceCard
    ? getSourceCardId(sourceCard, sourceCardId)
    : sourceCardId;
  const requestedCount = resolveRequestedCount(
    G,
    action,
    sourceCardId,
    playerId,
    sourceZone,
    sourceCard,
    revealOwnerId,
  );

  return {
    sourceZone,
    destinationZone,
    sourceCard,
    resolvedSourceCardId,
    requestedCount,
  };
}

function recordRevealHistory(
  G: GameState,
  revealedCards: CardInstance[],
  sourceZone: string,
  destinationZone: string | undefined,
  resolvedSourceCardId: string,
  ownerId: string,
  playerId: string,
  context?: ResolverContext,
) {
  if (revealedCards.length === 0) {
    return;
  }

  recordReveals(
    G,
    revealedCards,
    sourceZone,
    destinationZone,
    resolvedSourceCardId,
    ownerId,
    playerId,
    context,
  );
}

function getRevealResultCount(
  sourceZone: string,
  destinationZone: string | undefined,
  revealedCards: CardInstance[],
  revealedCardCount: number,
): number {
  return shouldPersistRevealInSource(sourceZone, destinationZone)
    ? revealedCards.length
    : revealedCardCount;
}

function rememberPublicHandReveals(
  G: GameState,
  cards: CardInstance[],
  { destinationZone, resolvedSourceCardId }: RevealExecutionContext,
  ownerId: string,
  playerId: string,
): void {
  const active = G.activeResolution;
  if (!active || (destinationZone && destinationZone !== 'none' && destinationZone !== 'hand')) {
    return;
  }

  active.publicHandReveals ??= {};
  for (const card of cards) {
    active.publicHandReveals[card.gameCardId] = {
      batchId: G.publicRevealBatchSequence ?? 0,
      ownerId,
      sourceCardId: resolvedSourceCardId,
      sourcePlayerId: playerId,
      nextHistoryIndex: G.turnHistory.events.length,
    };
  }
}

function recordAndFinalizeReveal(
  G: GameState,
  revealedCards: CardInstance[],
  revealContext: RevealExecutionContext,
  revealResolution: RevealResolution,
  playerId: string,
  faceUpTopCard: boolean,
  isPublic: boolean,
  context?: ResolverContext,
): ResolutionResult | void {
  if (isPublic) {
    recordRevealHistory(
      G,
      revealedCards,
      revealContext.sourceZone,
      revealContext.destinationZone,
      revealContext.resolvedSourceCardId,
      revealResolution.ownerId,
      playerId,
      context,
    );
  }
  const result = finalizeReveal(
    G,
    revealContext.sourceZone,
    revealContext.destinationZone,
    revealContext.sourceCard,
    revealContext.resolvedSourceCardId,
    revealResolution,
    faceUpTopCard,
    context,
  );
  if (result) return result;
  if (isPublic && revealContext.sourceZone === 'hand') {
    rememberPublicHandReveals(G, revealedCards, revealContext, revealResolution.ownerId, playerId);
    queueRecordedRevealAbilities(
      G,
      revealedCards,
      revealResolution.ownerId,
      revealContext.resolvedSourceCardId,
      playerId,
      G.publicRevealBatchSequence ?? 0,
      'hand',
      revealContext.destinationZone,
      context,
    );
  }
}

function revealScopedUnderCards(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): number {
  const chosenTargets = action.chosenTargets ?? [];
  const validTargets = new Set(
    getValidTargetsForAction(G, action, playerId, sourceCardId, context?.triggerContext),
  );
  if (
    new Set(chosenTargets).size !== chosenTargets.length ||
    chosenTargets.some((cardId) => !validTargets.has(cardId))
  )
    return 0;

  const count = getEffectiveCount(G, action, sourceCardId, playerId);
  const selections =
    extractChosenCardsFromSource(
      G,
      action.chosenTargets,
      'under',
      count === 'all' ? chosenTargets.length : (count ?? 1),
      true,
    ) ?? [];
  const cards = selections.map(({ card }) => card);
  setSavedActionResult(
    G,
    action.saveResultAs,
    cards.map(({ gameCardId }) => gameCardId),
  );
  if (cards.length && action.isPublic !== false)
    recordUnderCardReveal(G, cards, sourceCardId, playerId);
  return cards.length;
}

function revealDepartedAttachments(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): number | ResolutionResult {
  const eligible = getDepartedPrivateCards(G, playerId, sourceCardId, context?.triggerContext);
  const chosen = action.chosenTargets ?? [];
  const cards =
    action.target === 'choice'
      ? eligible.filter((card) => chosen.includes(card.gameCardId))
      : eligible;
  if (action.target === 'choice' && (chosen.length > 1 || cards.length !== chosen.length))
    return { status: 'INVALID', playerId };
  setSavedActionResult(
    G,
    action.saveResultAs,
    cards.map(({ gameCardId }) => gameCardId),
  );
  if (action.isPublic !== false)
    recordUnderCardReveal(G, cards, sourceCardId, playerId, 'sidelined');
  return cards.length;
}

function resolveExplicitRevealTargets(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): string[] | undefined {
  if (action.chosenTargets !== undefined) return action.chosenTargets;
  if (
    action.target === 'self' ||
    action.target === 'lastChosen' ||
    action.target === 'lastMovedCard' ||
    action.target === 'savedResult' ||
    action.target === 'savedResultRemainder'
  ) {
    return resolveTargetIds(G, action, sourceCardId, playerId, context?.triggerContext);
  }
  return undefined;
}

function revealFromZone(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): number | ResolutionResult {
  const faceUpTopCard = action.destinationZone === 'deck' && action.faceUpOnTop === true;
  const revealContext = buildRevealExecutionContext(G, action, sourceCardId, playerId);
  const revealOwnerId = getRevealOwnerId(G, action, playerId);
  const revealResolution = resolveRevealCards(
    G,
    resolveExplicitRevealTargets(G, action, revealContext.resolvedSourceCardId, playerId, context),
    revealContext.sourceZone,
    revealContext.requestedCount,
    revealContext.sourceCard,
    revealOwnerId,
    isCrossZoneReveal(revealContext.sourceZone, revealContext.destinationZone),
  );
  saveRevealResult(G, action, revealResolution);
  if (revealResolution.cards.length === 0) return 0;
  const revealedCards = prepareCardsForReveal(
    revealResolution.cards,
    revealContext.sourceZone,
    revealContext.destinationZone,
    action.isPublic !== false,
  );
  const result = recordAndFinalizeReveal(
    G,
    revealedCards,
    revealContext,
    revealResolution,
    playerId,
    faceUpTopCard,
    action.isPublic !== false,
    context,
  );
  return (
    result ??
    getRevealResultCount(
      revealContext.sourceZone,
      revealContext.destinationZone,
      revealedCards,
      revealResolution.cards.length,
    )
  );
}

function revealUnreservedHand(
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  context?: ResolverContext,
): number | ResolutionResult {
  const owner = getOpponentPlayerId(G, playerId);
  const hand = getPlayerField(G, owner).hand;
  const chosen = action.chosenTargets ?? [];
  if (chosen.length !== 1 || !hand.some((card) => card.gameCardId === chosen[0]))
    return { status: 'INVALID', playerId };
  const exposed = hand.filter((card) => card.gameCardId !== chosen[0]);
  setSavedActionResult(
    G,
    action.saveResultAs,
    exposed.map((c) => c.gameCardId),
  );
  if (exposed.length)
    recordReveals(G, exposed, 'hand', undefined, sourceCardId, owner, playerId, context);
  return exposed.length;
}

export const revealHandler = (
  G: GameState,
  action: RevealAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  context?: ResolverContext,
): number | ResolutionResult => {
  if (action.keepHidden) return revealUnreservedHand(G, action, sourceCardId, playerId, context);
  if (action.source === 'triggeringDeparture')
    return revealDepartedAttachments(G, action, sourceCardId, playerId, context);
  if (action.sourceZone === 'under' && action.parentRestrictions)
    return revealScopedUnderCards(G, action, sourceCardId, playerId, context);
  return revealFromZone(G, action, sourceCardId, playerId, context);
};
