import type { CardAbility, Field, GameState } from '@core-types';
import type { CardInstance } from '../../atoms/runtimeCard';
import { prepareAllyCostRemoval, moveSidelineCostCard } from '../../movement/allySidelineCost';
import { clearRaidBaseLink } from '../../movement/stackTopology';
import { getPlayerField, findCardById, canAffordCost } from '../queries';
import { canPayFieldOperationCost } from '../queries/canPayFieldOperationCost';
import { getReturnToHandCostTargets } from '../queries/returnToHandCost';
import { resolveDynamicCount } from '../queries/resolveDynamicCount';
import { moveCard } from './moveCard';
import { ResolutionResult } from '../types';
import { nanoid } from 'nanoid';
import { recordApPayment } from './recordApPayment';
import {
  type CostOrigin,
  getSelectedRestTargetCards,
  getRestTargetSelectionCount,
} from '../queries/restTargetCost';
import { getDetachFromUnderCandidates } from '../queries/detachFromUnderCost';
import { resolveTurnPhase } from '../../turnPhase';
import {
  getSidelineRemovalCostCount,
  getValidSidelineRemovalCostCards,
  getValidSidelineTargetCostCards,
} from '../queries/targetedCost';
import { payLastSidelinedCard } from '../../movement/ruleTransfers';
import { prepareHandToSidelineEnergyDecision } from '../queries/handToSidelineEnergy';
import type { ZoneChangeCause } from '../../../types/primitives/zoneChangeCause';

/**
 * Mutator that handles paying the cost for an ability.
 * Supports AP, sidelineSelf, removing from sideline, and placing from hand to sideline.
 */
export function payCost(
  G: GameState,
  cost: CardAbility['cost'],
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
  dryRun: boolean = false,
  origin: CostOrigin = 'ability',
): boolean | ResolutionResult {
  if (!cost) return true;

  if (!dryRun) {
    const profileDecision = prepareHandToSidelineEnergyDecision(
      G,
      cost,
      sourceCardId,
      playerId,
      selectedCardId,
    );
    if (profileDecision) return profileDecision;
  }

  if (!canAffordCost(G, cost, sourceCardId, playerId, selectedCardId, origin)) {
    return false;
  }

  if (dryRun) return true;

  return executeCostPayment(G, cost, sourceCardId, playerId, selectedCardId, origin);
}

function getCompleteRestPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  selectedCardId: string | string[] | undefined,
  origin: CostOrigin,
): CardInstance[] | undefined {
  const targets = getSelectedRestTargetCards(G, field, cost, sourceCardId, selectedCardId, origin);
  if (cost.restTarget && targets.length !== getRestTargetSelectionCount(cost)) return undefined;
  return targets;
}

function executeCostPayment(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId: string | string[] | undefined,
  origin: CostOrigin,
): boolean | ResolutionResult {
  const field = getPlayerField(G, playerId);
  const payment = prepareCostPayment(
    G,
    field,
    cost,
    sourceCardId,
    playerId,
    selectedCardId,
    origin,
  );
  if (!payment) return false;
  const first = payFieldCosts(G, field, cost, sourceCardId, playerId, payment.sidelineTargetIds);
  if (first !== undefined) return first;
  let result: ResolutionResult | false | void;
  result = executeSidelineRemovalPayment(G, field, cost, sourceCardId, playerId, selectedCardId);
  if (result) return result;
  result = executeReturnToHandPayment(G, field, cost, sourceCardId, playerId, selectedCardId);
  if (result) return result;
  executeRestTargetPayment(G, payment.restTargets, sourceCardId, playerId, origin);
  result = executeDetachFromUnderPayment(G, cost, sourceCardId, playerId, selectedCardId);
  if (result) return result;
  if (cost.placeFromHandToSideline || cost.discardRestrictions) {
    result = executeHandPayment(G, field, cost, sourceCardId, playerId, selectedCardId, origin);
    if (result) return result;
  }
  return true;
}

function payFieldCosts(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  sidelineTargetIds: string[],
): ResolutionResult | false | void {
  const wait = prepareAllyCostRemoval(
    G,
    cost.sidelineSelf ? [sourceCardId, ...sidelineTargetIds] : sidelineTargetIds,
    sourceCardId,
    playerId,
  );
  if (wait) return wait;
  executeApPayment(G, field, cost, sourceCardId, playerId);
  executeRestingPayment(G, cost, sourceCardId, playerId);

  let result: ResolutionResult | false | void;

  const sidelineEventStart = G.turnHistory.events.length;
  result = executeSidelineSelfPayment(G, cost, sourceCardId, playerId, sidelineEventStart);
  if (result === undefined)
    result = executeSidelineTargetPayment(
      G,
      cost,
      sourceCardId,
      playerId,
      sidelineEventStart,
      sidelineTargetIds,
    );
  if (G.activeResolution) delete G.activeResolution.sidelineCostChoices;
  return result;
}

function prepareCostPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId: string | string[] | undefined,
  origin: CostOrigin,
): { restTargets: CardInstance[]; sidelineTargetIds: string[] } | undefined {
  // Freeze the complete rest payment before AP, source rest or other costs mutate
  // conditions that could change the candidate set during this transaction.
  const restTargets = getCompleteRestPayment(G, field, cost, sourceCardId, selectedCardId, origin);
  if (!restTargets || !canAffordCost(G, cost, sourceCardId, playerId, selectedCardId, origin)) {
    return undefined;
  }
  const sidelineTargetIds = getFrozenSidelineTargetIds(
    G,
    field,
    cost,
    sourceCardId,
    selectedCardId,
  );
  if (sidelineTargetIds === undefined) return undefined;
  return { restTargets, sidelineTargetIds };
}

function getFrozenSidelineTargetIds(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  selectedCardId?: string | string[],
): string[] | undefined {
  if (!cost.sidelineTarget) return [];
  const requiredCount = cost.sidelineTarget.count ?? 1;
  const validIds = getValidSidelineTargetCostCards(G, field, cost, sourceCardId).map(
    (card) => card.gameCardId,
  );
  const selectedIds = getSelectedIds(selectedCardId);
  const targetIds = selectedIds.length ? selectedIds : validIds.slice(0, requiredCount);
  const validSet = new Set(validIds);
  if (
    targetIds.length !== requiredCount ||
    new Set(targetIds).size !== requiredCount ||
    !targetIds.every((id) => validSet.has(id))
  ) {
    return undefined;
  }
  return targetIds;
}

function executeApPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
) {
  if (!cost.ap) return;
  field.apAvailable -= cost.ap;
  let apToDeduct = cost.ap;
  for (const apCard of field.apLine) {
    if (apCard.isAvailable && !apCard.isUsed && apToDeduct > 0) {
      apCard.isUsed = true;
      apToDeduct--;
    }
  }
  recordApPayment(G, sourceCardId, playerId, cost.ap, 'abilityCost');
}

function executeRestingPayment(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
) {
  if (!cost.resting) return;
  const card = findCardById(G, sourceCardId);
  if (card) {
    restCardForCost(G, card, sourceCardId, sourceCardId, playerId);
  }
}

function restCardForCost(
  G: GameState,
  card: CardInstance,
  cardId: string,
  sourceCardId: string,
  playerId: string,
  origin: CostOrigin = 'ability',
) {
  const isSwitching = card.restForDuration === 0;
  card.restForDuration = 1;
  if (!isSwitching) return;

  G.turnHistory.events.push({
    type: 'cardRested',
    phase: resolveTurnPhase(G),
    cardId,
    causeCardId: sourceCardId,
    playerId,
    reason: 'cost',
    zoneChangeCause:
      origin === 'targetingTax'
        ? { category: 'cost' }
        : {
            category: 'cost',
            kind: 'paidCost',
            sourceCardId,
            sourcePlayerId: G.activeResolution?.playerId ?? playerId,
            sourceAbilityId: G.activeResolution?.ability?.id,
          },
  });
}

function executeSidelineSelfPayment(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  eventStart: number,
): ResolutionResult | false | void {
  if (cost.sidelineSelf) {
    const source = findCardById(G, sourceCardId);
    if (!source || !canAffordCost(G, { sidelineSelf: true }, sourceCardId, playerId)) {
      return false;
    }
    const result = moveSidelineCostCard(G, sourceCardId, sourceCardId, 'cost');
    if (result && typeof result === 'object' && 'status' in result) return result;
    return hasCostSidelineEvent(G, sourceCardId, sourceCardId, eventStart) ? undefined : false;
  }
}

function executeSidelineRemovalPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): ResolutionResult | false | void {
  if (cost.removeFromSidelineToRemoval === true) {
    payLastSidelinedCard(G, field, playerId, sourceCardId);
    return;
  }
  if (!cost.removeFromSidelineToRemoval) return;

  const selectedIds = getSelectedIds(selectedCardId);
  const targetIds = (
    selectedIds.length
      ? selectedIds
      : getValidSidelineRemovalCostCards(G, field, cost, sourceCardId).map(
          (card) => card.gameCardId,
        )
  ).slice(0, getSidelineRemovalCostCount(cost));
  const movementBatchId = nanoid(8);
  for (const targetId of targetIds) {
    const result = moveCard(G, targetId, 'removal', sourceCardId, undefined, {
      category: 'cost',
      kind: 'paidCost',
      sourceCardId,
      movementBatchId,
    });
    if (result && typeof result === 'object' && 'status' in result) return result;
  }
}

function hasCostSidelineEvent(
  G: GameState,
  cardId: string,
  sourceCardId: string,
  eventStart: number,
): boolean {
  return G.turnHistory.events
    .slice(eventStart)
    .some(
      (event) =>
        (event.type === 'sidelined' ||
          (event.type === 'movedToZone' &&
            event.to === 'removal' &&
            G.activeResolution?.sidelineCostChoices?.some(
              (c) => c.cardId === cardId && c.accepted,
            ))) &&
        event.cardId === cardId &&
        event.zoneChangeCause?.category === 'cost' &&
        event.zoneChangeCause.sourceCardId === sourceCardId,
    );
}

function executeSidelineTargetPayment(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  eventStart: number,
  targetIds: string[],
): ResolutionResult | false | void {
  if (!cost.sidelineTarget) return;
  const requiredCount = cost.sidelineTarget.count ?? 1;
  if (targetIds.length !== requiredCount || new Set(targetIds).size !== requiredCount) return false;
  if (!areSidelineTargetsPayable(G, targetIds, playerId, sourceCardId)) return false;
  const movementBatchId = nanoid(8);
  const movementResult = moveSidelineCostTargets(G, targetIds, sourceCardId, movementBatchId);
  if (movementResult) return movementResult;
  return hasAllCostSidelineEvents(G, targetIds, sourceCardId, eventStart) ? undefined : false;
}

function moveSidelineCostTargets(
  G: GameState,
  targetIds: string[],
  sourceCardId: string,
  movementBatchId: string,
): ResolutionResult | void {
  for (const targetId of targetIds) {
    const result = moveSidelineCostCard(G, targetId, sourceCardId, {
      category: 'cost',
      kind: 'paidCost',
      sourceCardId,
      movementBatchId,
    });
    if (result && typeof result === 'object' && 'status' in result) return result;
  }
}

function areSidelineTargetsPayable(
  G: GameState,
  targetIds: string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  return targetIds.every((targetId) => {
    const target = findCardById(G, targetId);
    return (
      !!target &&
      canPayFieldOperationCost(
        G,
        'sideline',
        target,
        playerId,
        sourceCardId,
        G.activeResolution?.context,
      )
    );
  });
}

function hasAllCostSidelineEvents(
  G: GameState,
  targetIds: string[],
  sourceCardId: string,
  eventStart: number,
): boolean {
  return targetIds.every((targetId) => hasCostSidelineEvent(G, targetId, sourceCardId, eventStart));
}

function executeHandPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId: string | string[] | undefined,
  origin: CostOrigin,
): ResolutionResult | void {
  const requiredCount = getRequiredHandPaymentCount(G, cost, sourceCardId, playerId);
  if (requiredCount === 0) return;

  const targetIds = getHandPaymentTargetIds(field, sourceCardId, selectedCardId, requiredCount);

  const movementBatchId = nanoid(8);
  // A targeting tax is an external requirement, so its discard is not payment for the acting card's ability.
  const cause: ZoneChangeCause =
    origin === 'targetingTax'
      ? { category: 'cost', movementBatchId }
      : { category: 'cost', kind: 'paidCost', sourceCardId, movementBatchId };
  for (const id of targetIds) {
    if (!isHandPaymentTarget(field, id, sourceCardId)) continue;
    const result = moveCard(G, id, 'sidelined', cause.sourceCardId, undefined, cause);
    if (result && typeof result === 'object' && 'status' in result) {
      return result;
    }
  }
}

function getRequiredHandPaymentCount(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
): number {
  if (!cost.dynamicSidelineCount) return cost.sidelineCount || 1;
  return Math.max(0, resolveDynamicCount(G, playerId, cost.dynamicSidelineCount, sourceCardId));
}

function getSelectedIds(selectedCardId?: string | string[]): string[] {
  if (Array.isArray(selectedCardId)) return selectedCardId;
  return selectedCardId ? [selectedCardId] : [];
}

function getHandPaymentTargetIds(
  field: Field,
  sourceCardId: string,
  selectedCardId: string | string[] | undefined,
  requiredCount: number,
): string[] {
  const selectedIds = getSelectedIds(selectedCardId);
  if (selectedIds.length > 0) return selectedIds;
  return field.hand
    .filter((c: CardInstance) => c.gameCardId !== sourceCardId)
    .map((c) => c.gameCardId)
    .slice(0, requiredCount);
}

function isHandPaymentTarget(field: Field, cardId: string, sourceCardId: string): boolean {
  return field.hand.some(
    (c: CardInstance) => c.gameCardId === cardId && c.gameCardId !== sourceCardId,
  );
}

function executeReturnToHandPayment(
  G: GameState,
  field: Field,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): ResolutionResult | void {
  if (!cost.returnToHand) return;
  const cardId =
    typeof selectedCardId === 'string'
      ? selectedCardId
      : getReturnToHandCostTargets(G, field, cost, sourceCardId, playerId).fallback;
  if (cardId) return moveCard(G, cardId, 'hand', sourceCardId, undefined, 'cost');
}

function executeRestTargetPayment(
  G: GameState,
  targets: CardInstance[],
  sourceCardId: string,
  playerId: string,
  origin: CostOrigin,
) {
  for (const target of targets) {
    restCardForCost(G, target, target.gameCardId, sourceCardId, playerId, origin);
  }
}

function selectDetachEntries(
  validTargets: ReturnType<typeof getDetachFromUnderCandidates>,
  count: number,
  selectedCardId?: string | string[],
) {
  if (selectedCardId === undefined) {
    return validTargets.slice(-count).reverse();
  }
  const selectedIds = Array.isArray(selectedCardId) ? selectedCardId : [selectedCardId];
  return selectedIds
    .map((id) => validTargets.find((candidate) => candidate.card.gameCardId === id))
    .filter((entry): entry is NonNullable<typeof entry> => !!entry);
}

function executeDetachFromUnderPayment(
  G: GameState,
  cost: NonNullable<CardAbility['cost']>,
  sourceCardId: string,
  playerId: string,
  selectedCardId?: string | string[],
): ResolutionResult | void {
  if (!cost.detachFromUnder) return;

  const validTargets = getDetachFromUnderCandidates(
    G,
    cost.detachFromUnder,
    sourceCardId,
    playerId,
  );
  if (!validTargets.length) return;

  const count = cost.detachFromUnder.count || 1;
  const destinationZone = cost.detachFromUnder.destinationZone;
  for (const entry of selectDetachEntries(validTargets, count, selectedCardId)) {
    const result = detachAndMove(
      G,
      entry.parentCard,
      entry.card.gameCardId,
      destinationZone,
      sourceCardId,
    );
    if (result) return result;
  }
}

function detachAndMove(
  G: GameState,
  parentCard: CardInstance,
  cardId: string,
  destinationZone: string,
  sourceCardId: string,
): ResolutionResult | void {
  // Check if the card being detached is the raidedCard
  if (parentCard.raidedCard === cardId) {
    clearRaidBaseLink(parentCard);
  }

  return moveCard(G, cardId, destinationZone, sourceCardId, undefined, 'cost');
}
