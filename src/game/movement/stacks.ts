import { cardStorage } from './cardStorage';
import type { CardInstance, CardVisibility, Field, GameState } from '@core-types';
import { clearTargetRestrictionsForFieldDeparture } from '../effectResolver/automaticReady';
import type { ResolutionResult, ResolverContext } from '../effectResolver/types';
import type { ActionZones } from '../../types/primitives/concepts';
import { logger } from '@engine/utils';
import { executeRaidBaseDetachment, moveCard } from './movement';
import { applyPlayEntryState } from '../effectResolver/mutators/applyPlayEntryState';
import { updateEnergyAvailable } from '../effectResolver/mutators/updateEnergyAvailable';
import { canEnterFieldZone } from '../effectResolver/queries/canEnterFieldZone';
import { findCardContainer } from '../effectResolver/queries/findCardContainer';
import { findCardById } from '../effectResolver/queries/findCardById';
import { getPlayerField } from '../effectResolver/queries/getPlayerField';
import { clearRaidTargetFieldEffects } from '../effectResolver/mutators/clearRaidTargetFieldEffects';
import { clearCardUsedAbilities } from '../effectResolver/mutators/markAbilityUsed';
import { getPower } from '../effectResolver/queries/getPower';
import {
  captureRaidDispatchState,
  type RaidTriggerState,
  getRaidTriggerBase,
} from '../effectResolver/queries/getRaidTriggerBase';
import { getSidelineReplacementPaymentCard } from '../effectResolver/queries/sidelineReplacementPayment';
import { getTurnPlayerId } from '../effectResolver/queries/getTurnPlayerId';
import {
  removePassiveFieldEffectsForSource,
  syncPassiveStatModifierFieldEffects,
} from '../effectResolver/passiveFieldEffects/sync';
import { clearRaidBaseLink, clearRaidCardEffects, performRaid } from './stackTopology';

function removeCardFromSource(G: GameState, sourceCardId: string) {
  const source = findCardContainer(G, sourceCardId);
  if (!source) return;
  const index = source.container.findIndex((c: CardInstance) => c?.gameCardId === sourceCardId);
  if (index !== -1) cardStorage.remove(source.container, index, 1);
}

export function getPreRaidBasePower(
  G: GameState,
  target: CardInstance,
  playerId: string,
  turnPlayerId: string,
): number {
  return getPower(getRaidTriggerBase(target) ?? target, G, playerId, turnPlayerId);
}

/**
 * Shared orchestration for executing a raid and its post-processing:
 *   1. Install the Raid stack in the validated slot
 *   2. Register the new top's field passives
 *   3. Refresh energy and passive keywords
 */
export function executeRaid(
  G: GameState,
  field: Field,
  playerId: string,
  raidCard: CardInstance,
  targetCard: CardInstance,
  targetZone: 'frontLine' | 'energyLine',
  targetCardIndex: number,
  sourceCardId: string,
  turnPlayerId: string,
  raidBasePower?: number,
): number | undefined {
  if (!canEnterFieldZone(G, raidCard, playerId, targetZone)) return;
  const basePower = raidBasePower ?? getPreRaidBasePower(G, targetCard, playerId, turnPlayerId);
  removeCardFromSource(G, sourceCardId);
  clearRaidTargetFieldEffects(G, targetCard.gameCardId);
  clearCardUsedAbilities(G, targetCard);
  clearCardUsedAbilities(G, raidCard);
  performRaid(G, field, playerId, raidCard, targetCard, targetZone, targetCardIndex);
  const raidedUnit = field[targetZone][targetCardIndex];
  const didPlaceRaid = raidedUnit?.gameCardId === sourceCardId;
  if (didPlaceRaid) {
    applyPlayEntryState(G, raidedUnit, playerId);
    syncPassiveStatModifierFieldEffects(G, raidedUnit, playerId);
  }
  updateEnergyAvailable(G, field, playerId);
  return basePower;
}

/** A newly Raided unit does not inherit effects received by the old unit. */
function clearReceivedRaidUnitEffects(G: GameState, card: CardInstance): void {
  clearRaidCardEffects(card);
  clearRaidTargetFieldEffects(G, card.gameCardId);
  clearCardUsedAbilities(G, card);
}

type TransferState = {
  source: CardInstance;
  origin: NonNullable<ReturnType<typeof findCardContainer>>;
  field: ReturnType<typeof getPlayerField>;
  target: CardInstance;
  targetIndex: number;
  base: CardInstance;
  originIndex: number;
  raidTriggers: RaidTriggerState;
  turnPlayerId: string;
};

function getTransferState(
  G: GameState,
  selected: string,
  sourceCardId: string,
  playerId: string,
): TransferState | undefined {
  const sourceState = getTransferSourceState(G, sourceCardId);
  if (!sourceState) return undefined;
  const targetState = getTransferTargetState(G, selected, playerId);
  if (!targetState) return undefined;
  return {
    ...sourceState,
    ...targetState,
    raidTriggers: JSON.parse(
      JSON.stringify(captureRaidDispatchState(G, targetState.target)),
    ) as RaidTriggerState,
    turnPlayerId: G.activeResolution?.turnPlayerId ?? G.combatState.attackerId ?? playerId,
  };
}

function getTransferSourceState(
  G: GameState,
  sourceCardId: string,
): Pick<TransferState, 'source' | 'origin' | 'base' | 'originIndex'> | undefined {
  const source = findCardById(G, sourceCardId);
  const origin = findCardContainer(G, sourceCardId);
  const base = source?.cardsUnder?.find((card) => card.gameCardId === source.raidedCard);
  const originIndex = origin?.container.findIndex((card) => card.gameCardId === sourceCardId) ?? -1;
  if (!source || !origin || !base || originIndex < 0) return undefined;
  return { source, origin, base, originIndex };
}

function getTransferTargetState(
  G: GameState,
  selected: string,
  playerId: string,
): Pick<TransferState, 'field' | 'target' | 'targetIndex'> | undefined {
  const field = getPlayerField(G, playerId);
  const targetIndex = field.frontLine.findIndex((card) => card.gameCardId === selected);
  const target = field.frontLine[targetIndex];
  return target ? { field, target, targetIndex } : undefined;
}

export function transferRaidTop(
  G: GameState,
  targetId: string,
  sourceCardId: string,
  playerId: string,
) {
  const state = getTransferState(G, targetId, sourceCardId, playerId);
  if (!state) return undefined;
  const { completed, raidBasePower } = executeTransferRaid(G, state, playerId);
  if (!completed?.isRaided) return undefined;
  return {
    completed,
    raidBasePower,
    target: state.target,
    raidTriggers: state.raidTriggers,
    originZone: state.origin.zone,
    turnPlayerId: state.turnPlayerId,
  };
}

function executeTransferRaid(G: GameState, state: TransferState, playerId: string) {
  const { source, origin, field, target, targetIndex, base, originIndex, turnPlayerId } = state;
  const basePowerBeforeTransfer = getPreRaidBasePower(G, target, playerId, turnPlayerId);
  const restoredBase = {
    ...base,
    visibility: 'public' as const,
    restForDuration: source.restForDuration,
    cardsUnder: source.cardsUnder!.filter((card) => card.gameCardId !== base.gameCardId),
  };
  const detachedTop = { ...source, cardsUnder: [], isRaided: false, raidedCard: undefined };
  clearReceivedRaidUnitEffects(G, restoredBase);
  clearReceivedRaidUnitEffects(G, detachedTop);
  cardStorage.replaceAt(origin.container, originIndex, restoredBase);
  syncPassiveStatModifierFieldEffects(G, restoredBase, playerId);
  const raidBasePower = executeRaid(
    G,
    field,
    playerId,
    detachedTop,
    target,
    'frontLine',
    targetIndex,
    source.gameCardId,
    turnPlayerId,
    basePowerBeforeTransfer,
  );
  return { completed: findCardById(G, source.gameCardId), raidBasePower };
}

type DeRaidOptions = Readonly<{
  detachBase?: boolean;
  moveLocation?: 'top' | 'bottom';
  visibility?: CardVisibility;
}>;

type DeRaidResult =
  | { kind: 'invalid' | 'prevented' }
  | { kind: 'pending'; resolution: ResolutionResult }
  | { kind: 'settled'; baseCardId?: string };

type DeRaidedCard = CardInstance & {
  cardsUnder: NonNullable<CardInstance['cardsUnder']>;
};

type DeRaidTarget = {
  containerInfo: NonNullable<ReturnType<typeof findCardContainer>>;
  card: DeRaidedCard;
};

export function deRaidStack(
  G: GameState,
  targetId: string,
  sourceCardId: string,
  destinationZone: ActionZones,
  action: DeRaidOptions,
  ctx?: ResolverContext,
): DeRaidResult {
  const deRaidTarget = findDeRaidTarget(G, targetId);
  if (!deRaidTarget) return { kind: 'invalid' };
  const { containerInfo, card } = deRaidTarget;

  const targetOwnerId = containerInfo.playerId;

  // 1. Extract the base card from the raid stack
  const baseCardId = card.raidedCard;
  if (!baseCardId) return { kind: 'invalid' };
  const baseCardIndex = card.cardsUnder.findIndex((c) => c.gameCardId === baseCardId);
  if (baseCardIndex === -1) return { kind: 'invalid' };

  if (!canMoveDeRaidedCard(G, card, baseCardIndex, action, targetOwnerId, destinationZone))
    return { kind: 'invalid' };

  if (action.detachBase) {
    return detachRaidBase(G, baseCardId, targetId, destinationZone, sourceCardId, action, ctx);
  }

  if (!['frontLine', 'energyLine'].includes(destinationZone)) {
    clearTargetRestrictionsForFieldDeparture(G, targetId, targetOwnerId);
    removePassiveFieldEffectsForSource(G, targetId);
  }
  const [baseCard] = cardStorage.remove(card.cardsUnder, baseCardIndex, 1);

  // 2. Clear raid status on the top card
  clearRaidBaseLink(card);

  // 3. Promote base card to the field at the same index
  const fieldIndex = containerInfo.container.findIndex((c) => c.gameCardId === targetId);
  const promotedBase = baseCard as CardInstance;
  clearRaidCardEffects(promotedBase);
  clearRaidTargetFieldEffects(G, promotedBase.gameCardId);
  clearCardUsedAbilities(G, promotedBase);
  cardStorage.replaceZone(promotedBase, 'cardsUnder', [
    ...(promotedBase.cardsUnder ?? []),
    ...card.cardsUnder,
  ]);
  cardStorage.replaceZone(card, 'cardsUnder', []);
  promotedBase.restForDuration = Math.min(card.restForDuration ?? 0, 1);
  promotedBase.visibility = 'public';
  cardStorage.replaceAt(containerInfo.container, fieldIndex, promotedBase);
  syncPassiveStatModifierFieldEffects(G, promotedBase, targetOwnerId);

  // 4. Move the original top card to the destination zone owned by the target stack.
  const moved = executeMoveTopCard(G, targetOwnerId, card, destinationZone, action.moveLocation);
  return moved ? { kind: 'settled', baseCardId: baseCard.gameCardId } : { kind: 'invalid' };
}

function detachRaidBase(
  G: GameState,
  cardId: string,
  hostId: string,
  destinationZone: ActionZones,
  sourceCardId: string,
  action: DeRaidOptions,
  context?: ResolverContext,
): DeRaidResult {
  const result = executeRaidBaseDetachment(G, {
    cardId,
    hostId,
    destinationZone,
    sourceCardId,
    moveLocation: action.moveLocation,
    visibility: action.visibility,
    context,
  });
  if (result.kind === 'pending') return result;
  if (result.kind === 'moved') {
    return result.movement.actualZone === destinationZone
      ? { kind: 'settled', baseCardId: cardId }
      : { kind: 'settled' };
  }
  return { kind: result.kind === 'prevented' ? 'prevented' : 'invalid' };
}

function findDeRaidTarget(G: GameState, targetId: string): DeRaidTarget | null {
  const containerInfo = findCardContainer(G, targetId);
  const card = findCardById(G, targetId);

  if (!containerInfo || !card || !card.isRaided || !card.raidedCard || !card.cardsUnder?.length) {
    logger.debug(`deRaid: card ${targetId} is not a valid raided unit`);
    return null;
  }

  return { containerInfo, card: card as DeRaidedCard };
}

function canMoveDeRaidedCard(
  G: GameState,
  card: DeRaidedCard,
  baseCardIndex: number,
  action: DeRaidOptions,
  targetOwnerId: string,
  destinationZone: string,
): boolean {
  const movingCard = action.detachBase ? card.cardsUnder[baseCardIndex] : card;
  return !!movingCard && canEnterFieldZone(G, movingCard, targetOwnerId, destinationZone);
}

function executeMoveTopCard(
  G: GameState,
  playerId: string,
  card: CardInstance,
  destinationZone: string,
  moveLocation: 'top' | 'bottom' = 'top',
): boolean {
  if (!canEnterFieldZone(G, card, playerId, destinationZone)) return false;
  const targetField = getPlayerField(G, playerId);
  const distContainer = targetField[destinationZone as keyof Field] as CardInstance[];

  if (Array.isArray(distContainer)) {
    if (moveLocation === 'top') {
      cardStorage.insert(distContainer, [card]);
    } else {
      cardStorage.insert(distContainer, [card], 0);
    }
  }
  return true;
}

/** Commit one exact replacement payment; success means the actual card reached its owner's sideline. */
export function commitSidelineReplacementPayment(
  G: GameState,
  providerSourceId: string,
  playerId: string,
  paymentSource: 'source' | 'raidBase',
  expectedPaymentCardId: string,
  options: { sourceAbilityId?: string; turnPlayerId?: string } = {},
): boolean {
  const context = getPaymentContext(
    G,
    providerSourceId,
    playerId,
    paymentSource,
    expectedPaymentCardId,
  );
  if (!context) return false;
  const { payment, provider } = context;
  const previousLink = clearRaidLinkForPayment(provider, paymentSource);
  movePaymentCard(G, payment.gameCardId, providerSourceId, playerId, options);
  const paid = isPaymentCommitted(G, payment.gameCardId, playerId);
  if (
    !paid &&
    previousLink &&
    provider.cardsUnder?.some((card) => card.gameCardId === previousLink.raidedCard)
  ) {
    restoreRaidLink(provider, previousLink);
  }
  return paid;
}

type PaymentContext = {
  payment: NonNullable<ReturnType<typeof getSidelineReplacementPaymentCard>>;
  provider: NonNullable<ReturnType<typeof findCardById>>;
};

function getPaymentContext(
  G: GameState,
  providerSourceId: string,
  playerId: string,
  paymentSource: 'source' | 'raidBase',
  expectedPaymentCardId: string,
): PaymentContext | undefined {
  const provider = findCardById(G, providerSourceId);
  const payment = getSidelineReplacementPaymentCard(
    G,
    providerSourceId,
    playerId,
    paymentSource,
    expectedPaymentCardId,
  );
  return provider && payment ? { provider, payment } : undefined;
}

function clearRaidLinkForPayment(
  provider: PaymentContext['provider'],
  paymentSource: 'source' | 'raidBase',
): { isRaided?: boolean; raidedCard?: string } | undefined {
  if (paymentSource !== 'raidBase') return undefined;
  const previous = { isRaided: provider.isRaided, raidedCard: provider.raidedCard };
  clearRaidBaseLink(provider);
  return previous;
}

function restoreRaidLink(
  provider: PaymentContext['provider'],
  previous: { isRaided?: boolean; raidedCard?: string },
): void {
  Object.assign(provider, previous);
}

function movePaymentCard(
  G: GameState,
  paymentCardId: string,
  providerSourceId: string,
  playerId: string,
  options: { sourceAbilityId?: string; turnPlayerId?: string },
): void {
  moveCard(
    G,
    paymentCardId,
    'sidelined',
    providerSourceId,
    { triggerContext: { playerId, turnPlayerId: options.turnPlayerId ?? getTurnPlayerId(G) } },
    {
      category: 'ability',
      kind: 'directSideline',
      sourceCardId: providerSourceId,
      sourcePlayerId: playerId,
      sourceAbilityId: options.sourceAbilityId,
    },
    undefined,
    false,
    undefined,
    { replacementPayment: true },
  );
}

function isPaymentCommitted(G: GameState, paymentCardId: string, playerId: string): boolean {
  const destination = findCardContainer(G, paymentCardId);
  return destination?.zone === 'sidelined' && destination.playerId === playerId;
}
