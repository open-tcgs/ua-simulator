import { resolveCardDefinition,  findPrintedAbilityById, getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import { GameState, DrawAction, Field } from '@core-types';
import type { CardsDrawnEvent } from '../../types/gameEvent/cardsDrawn';
import type { CardInstance } from '../../types/card/publicTypes';
import { logger } from '@engine/utils';
import { transferDeckDraw } from '../movement/piles';
import type { DrawTransferResult } from '../movement/contracts';
import { recordDeckDepletionLoss } from '../gameEnd';
import { captureCardLabel } from '../gameLogCards';
import { findCardContainer, getEffectiveCount, getPlayerField } from '../effectResolver/queries';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import { resolveTurnPhase } from '../turnPhase';
import { getRedirectedDrawRecipient } from '../effectResolver/queries/getRedirectedDrawRecipient';

export function resolveDrawTargetPlayerId(
  G: GameState,
  playerId: string,
  action: DrawAction,
): string {
  const lastChosenOwner = getLastChosenOwner(G);
  if (action.targetPlayer === 'lastChosenOwner' && lastChosenOwner) {
    return lastChosenOwner;
  }

  return action.targetPlayer === 'opponent' ? getOpponentPlayerId(G, playerId) : playerId;
}

function getOpponentPlayerId(G: GameState, playerId: string): string {
  return playerId === G.playerId ? G.playerTwoId! : G.playerId!;
}

function getLastChosenOwner(G: GameState): string | undefined {
  const lastChosenId = G.activeResolution?.selectedTargets?.[0] ?? G.activeResolution?.targets?.[0];
  if (!lastChosenId) return undefined;
  return findCardContainer(G, lastChosenId)?.playerId;
}

function recordLastDrawnCard(G: GameState, snapshot: DrawTransferResult['lastDrawn']) {
  if (!G.activeResolution || !snapshot) {
    return;
  }

  G.activeResolution.lastMovedCardId = snapshot.cardId;
  G.activeResolution.lastMovedCardSourceZone = 'deck';
  G.activeResolution.lastMovedCardSourceVisibility = snapshot.sourceVisibility;
  G.activeResolution.lastMovedCardCurrentBp = undefined;
  G.activeResolution.lastMovedCardCurrentRequiredEnergy = undefined;
}

export function executeDrawForPlayer(
  G: GameState,
  targetPlayerId: string,
  destinationZone: DrawAction['destinationZone'],
  requestedCount: number,
  reason: CardsDrawnEvent['reason'] = 'ability',
  source?: CardsDrawnEvent['source'],
  sourceEdge?: DrawAction['sourceEdge'],
): number {
  const field = getPlayerField(G, targetPlayerId);
  if (requestedCount > 0 && field.deck.length === 0) {
    if (reason === 'turnStart') recordDeckDepletionLoss(G, targetPlayerId);
    return 0;
  }
  clearDrawnCards(field.hand);

  if (destinationZone === 'life') {
    logger.debug(
      `Executing draw to life: count=${requestedCount}, current life=${field.life.length}`,
    );
    const { count: actualDrawn, lastDrawn } = transferDeckDraw(field, {
      destination: 'life',
      requestedCount,
      sourceEdge,
    });
    markDrawnCards(field.life, actualDrawn);
    recordLastDrawnCard(G, lastDrawn);
    return actualDrawn;
  }

  logger.debug(`Executing draw: count=${requestedCount}, current hand=${field.hand.length}`);
  const { count: actualDrawn, lastDrawn } = transferDeckDraw(field, {
    destination: 'hand',
    requestedCount,
    sourceEdge,
  });
  markDrawnCards(field.hand, actualDrawn);
  if (actualDrawn > 0) {
    const drawnCards = field.hand.slice(-actualDrawn).map(captureCardLabel);
    G.turnHistory.events.push({
      type: 'cardsDrawn',
      playerId: targetPlayerId,
      count: actualDrawn,
      reason,
      drawnCards: sourceEdge === 'bottom' ? drawnCards : drawnCards.reverse(),
      ...(source ? { source } : {}),
    });
  }
  recordLastDrawnCard(G, lastDrawn);
  logger.debug(`Executed draw: new hand=${field.hand.length}, actual=${actualDrawn}`);
  return actualDrawn;
}

function markDrawnCards(destination: Field['hand'], count: number) {
  if (count <= 0) return;
  destination.slice(-count).forEach((card) => {
    card.drawnThisTurn = true;
  });
}

function clearDrawnCards(hand: Field['hand']) {
  hand.forEach((card) => {
    card.drawnThisTurn = false;
  });
}

function getDrawCount(
  G: GameState,
  action: DrawAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  field: Field,
): number {
  const effectiveCount = getEffectiveCount(G, action, sourceCardId, playerId);
  const count =
    effectiveCount === 'all' ? field.deck.length : (effectiveCount ?? action.count ?? lastCount);
  return Math.max(0, count);
}

function getSourceControllerId(
  G: GameState,
  sourceCardId: string,
  fallbackPlayerId: string,
): string {
  return findCardContainer(G, sourceCardId)?.playerId ?? fallbackPlayerId;
}

type AbilityDrawSource = {
  cardId?: string;
  abilityId?: string;
  controllerId: string;
};

export function executeAbilityDraw(
  G: GameState,
  targetPlayerId: string,
  action: DrawAction,
  count: number,
  origin: AbilityDrawSource,
): number {
  const recipient =
    count > 0 && action.destinationZone !== 'life'
      ? getRedirectedDrawRecipient(G, targetPlayerId, origin.controllerId)
      : targetPlayerId;
  const source = getPublicDrawSource(G, action, origin.cardId, origin.abilityId);
  const actualDrawn = executeDrawForPlayer(
    G,
    recipient,
    action.destinationZone,
    count,
    'ability',
    source,
    action.sourceEdge,
  );
  if (actualDrawn > 0 && action.destinationZone !== 'life' && recipient === origin.controllerId) {
    triggerAbilities(G, 'onOwnAbilityDraw', {
      playerId: recipient,
      turnPlayerId: G.turnPlayerId ?? getTurnPlayerId(G),
      phase: resolveTurnPhase(G),
      reason: 'ability',
      abilityDraw: {
        recipientId: recipient,
        controllerId: origin.controllerId,
        count: actualDrawn,
      },
    });
  }
  return actualDrawn;
}

function getPublicDrawSource(
  G: GameState,
  action: DrawAction,
  sourceCardId?: string,
  sourceAbilityId?: string,
): CardsDrawnEvent['source'] {
  if (!sourceCardId) return undefined;
  const card = findPublicDrawCard(G, sourceCardId);
  if (!card) return undefined;
  const ability = resolveDrawAbility(G, card, action, sourceAbilityId);
  return {
    cardName: resolveCardDefinition(card).name,
    ...(ability?.timing ? { timing: ability.timing } : {}),
    ...(ability?.description ? { description: ability.description } : {}),
  };
}

function findPublicDrawCard(G: GameState, sourceCardId: string) {
  const location = findCardContainer(G, sourceCardId);
  const card = location?.container.find((candidate) => candidate?.gameCardId === sourceCardId);
  if (!card) return undefined;
  const publiclyKnown =
    card.visibility === 'public' ||
    G.publicReveals?.some((reveal) => reveal.cardId === sourceCardId) ||
    G.turnHistory.events.some(
      (event) => event.type === 'playedCard' && event.cardId === sourceCardId,
    );
  return publiclyKnown ? card : undefined;
}

function resolveDrawAbility(
  G: GameState,
  card: CardInstance,
  action: DrawAction,
  sourceAbilityId?: string,
) {
  const active = G.activeResolution;
  const activeAbility = active?.sourceCardId === card.gameCardId ? active.ability : undefined;
  if (activeAbility && (!sourceAbilityId || activeAbility.id === sourceAbilityId)) {
    return activeAbility;
  }
  return sourceAbilityId
    ? findPrintedAbilityById(card, sourceAbilityId)
    : getPrintedAbilities(card).find((candidate) => candidate.actions.includes(action));
}

function executeAutomaticDraw(
  G: GameState,
  action: DrawAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  sourceAbilityId?: string,
): number {
  const targetPlayerId = resolveDrawTargetPlayerId(G, playerId, action);
  const field = getPlayerField(G, targetPlayerId);
  const count = getDrawCount(G, action, sourceCardId, playerId, lastCount, field);
  return executeAbilityDraw(G, targetPlayerId, action, count, {
    cardId: sourceCardId,
    abilityId: sourceAbilityId,
    controllerId: getSourceControllerId(G, sourceCardId, playerId),
  });
}

function resolveDrawChoice(
  G: GameState,
  action: DrawAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  sourceAbilityId?: string,
): number | ResolutionResult {
  const active = G.activeResolution;
  const drawChoice = action.drawChoice;
  if (!active || !drawChoice)
    return executeAutomaticDraw(G, action, sourceCardId, playerId, lastCount, sourceAbilityId);

  const targetPlayerId = resolveDrawTargetPlayerId(G, playerId, action);
  const field = getPlayerField(G, targetPlayerId);
  const resolvedCount = getDrawCount(G, action, sourceCardId, playerId, lastCount, field);
  const min = drawChoice.min;
  const max = Math.min(resolvedCount, drawChoice.max ?? resolvedCount, field.deck.length);

  if (max <= 0 && min === 0) return 0;
  if (min > max) {
    logger.warn(`drawChoice invalid bounds at runtime: min=${min}, max=${max}`);
    return 0;
  }
  const sourceControllerId = getSourceControllerId(G, sourceCardId, playerId);
  if (min === max) {
    return executeAbilityDraw(G, targetPlayerId, action, min, {
      cardId: sourceCardId,
      abilityId: sourceAbilityId,
      controllerId: sourceControllerId,
    });
  }

  active.drawChoice = {
    actionIndex: active.actionIndex ?? 0,
    sourceCardId,
    abilityId: active.ability?.id,
    resolverPlayerId: playerId,
    sourceControllerId,
    decisionOwnerId: targetPlayerId,
    targetPlayerId,
    min,
    max,
    label: drawChoice.label,
  };

  return {
    status: 'WAITING_FOR_INPUT',
    stage: 'drawChoice',
    playerId: targetPlayerId,
  };
}

/**
 * Handle 'draw' action.
 */
export const drawHandler = (
  G: GameState,
  action: DrawAction,
  sourceCardId: string,
  playerId: string,
  lastCount: number,
  ctx?: ResolverContext,
): number | ResolutionResult => {
  const sourceAbilityId = ctx?.triggerContext?.specificAbilityId;
  if (action.drawChoice) {
    return resolveDrawChoice(G, action, sourceCardId, playerId, lastCount, sourceAbilityId);
  }

  return executeAutomaticDraw(G, action, sourceCardId, playerId, lastCount, sourceAbilityId);
};
