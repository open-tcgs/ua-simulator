import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { canConfirmSnipeTax, confirmSnipeTax } from '../combat/snipeTax';
import { lockTurnHistory } from '../../../atoms/history';
import { isWithinFieldSelectionStatSum } from '../../queries/fieldSelectionStatSum';
import { hasRequiredSelectionStatSum } from '../../queries/hasRequiredSelectionStatSum';
import { getNormalPlayOrigin } from '../../queries/normalPlayOrigin';
import { canPlayCard } from '../../queries/canPlayCard';
import { checkPlayRestrictions } from '../../queries/checkPlayRestrictions';
import { canEnterFieldZone } from '../../queries/canEnterFieldZone';
import { consumeQuotedPlayCostReductions } from '../../mutators/consumePlayCostReductions';
import {
  buildPrePlayTargetAction,
  getAffordablePrePlayTargets,
  buildPrePlayRevealAction,
  getPrePlayRevealEventApCost,
  getValidPrePlayRevealTargets,
  quotePrePlayEvent,
  quotePrePlayRevealEvent,
} from '../../queries/prePlayEvent';
import { captureHandUse } from '../../mutators/playedCardHistory';
import type { PlayCostQuote } from '../../queries/getEffectivePlayCost';
import { GameState, PendingPrePlayEvent, TargetingTax } from '@core-types';
import { canAffordCost, getPlayerField, findCardById, findCardContainer } from '../../queries';
import { handleUnpaidTaxes } from './handleUnpaidTaxes';
import { handleCostPayment } from './handleCostPayment';
import { calculateTargetingTaxes } from './calculateTargetingTaxes';
import { canExecuteActionStep, executeActionStep } from './executeActionStep';
import { ConfirmAbilityTargetsResult } from './types';
import { logger } from '@engine/utils';
import { payPlayAp } from '../../mutators/payPlayAp';
import { recordApPayment } from '../../mutators/recordApPayment';
import { recordPublicReveal } from '../../mutators/recordPublicReveal';
import { playCardLogic } from '../../mutators/playCardLogic';
import { hasRequiredSelectionEnergy } from '../../queries/hasRequiredSelectionEnergy';
import { resolveTurnPlayerId } from '../../queries/resolveTurnPlayerId';
import {
  matchesHandToSidelineRestrictions,
  prepareHandToSidelineEnergyDecision,
} from '../../queries/handToSidelineEnergy';
import { hasMandatoryRaidCompletion } from '../abilityMoves/raid/mandatoryRaidTrigger';
import { isActiveRaidBaseSelection, isLifeRaidAbility } from '../abilityMoves/raid/raidDecision';
import {
  canAffordTargetingTaxes,
  getPendingTaxChoices,
  canConfirmTaxPayment,
} from '../../queries/targetingTaxes';
import { revalidateSwitchStateTargets } from './revalidateConfirmedTargets';

/**
 * Orchestrates the confirmation of ability targets, including tax calculation and cost payment.
 * Returns the final hit count if an action was executed, or null if waiting for more input (taxes/cost).
 */
export function confirmAbilityTargets(G: GameState, playerId: string): ConfirmAbilityTargetsResult {
  if (G.activeResolution?.snipeTaxTargetId) return confirmSnipeTax(G, playerId);
  const prePlayResult = confirmPendingPrePlayEventTarget(G, playerId);
  if (prePlayResult) return prePlayResult;

  const activeResolution = getActiveResolutionToConfirm(G);
  if (!activeResolution) {
    logger.debug(
      `confirmAbilityTargets returning INVALID: activeResolution.ability (${!!G.activeResolution?.ability}) pendingAbilities.length (${G.pendingAbilities.length})`,
    );
    return { status: 'INVALID' };
  }

  const pending = G.pendingAbilities[0];

  // 1. Handle Unpaid Taxes
  if (activeResolution.unpaidTaxes && activeResolution.unpaidTaxes.length > 0) {
    return handleUnpaidTaxes(G, pending);
  }

  // 2. Handle Ability Cost Payment
  if (activeResolution.isPayingCost) {
    return handleCostPayment(G, pending);
  }

  if (isActiveLifeRaidBaseSelection(G)) return { status: 'INVALID' };
  return confirmSelectedAbilityTargets(G, playerId, activeResolution, pending);
}

// The Raid move applies the chosen base and its exact admission rules.
function isActiveLifeRaidBaseSelection(G: GameState): boolean {
  return isLifeRaidAbility(G.activeResolution?.ability) && isActiveRaidBaseSelection(G);
}

function confirmSelectedAbilityTargets(
  G: GameState,
  playerId: string,
  activeResolution: NonNullable<GameState['activeResolution']>,
  pending: NonNullable<GameState['pendingAbilities'][number]>,
): ConfirmAbilityTargetsResult {
  const profileWait = getSidelineProfileWait(G, activeResolution, pending);
  if (profileWait) return profileWait;

  if (!hasValidConfirmedTargets(G, pending, activeResolution)) {
    return { status: 'INVALID' };
  }

  if ((activeResolution.targets?.length ?? 0) === 0 && hasMandatoryRaidCompletion(G)) {
    logger.debug('confirmAbilityTargets returning INVALID: mandatory Raid is available');
    return { status: 'INVALID' };
  }

  const taxesToPay = calculateTargetingTaxes(G, pending);
  if (taxesToPay.length > 0) {
    if (
      !canExecuteActionStep(G, pending) ||
      !canAffordTargetingTaxes(G, taxesToPay, {
        sourceCardId: pending.sourceCardId,
        playerId: pending.playerId,
        turnPlayerId: activeResolution.turnPlayerId,
        context: pending.context,
      })
    ) {
      return { status: 'INVALID' };
    }
    setupTaxes(G, taxesToPay, playerId);
    return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId: pending.playerId };
  }

  return executeActionStep(G, pending);
}

/**
 * Read-only legality predicate for the public confirmation move. Interactive
 * tax/cost continuation must satisfy the same payment validator used during
 * execution; normal target confirmation uses the same target-bound validator.
 */
export function canConfirmAbilityTargets(G: GameState, playerId: string): boolean {
  if (G.activeResolution?.snipeTaxTargetId) return canConfirmSnipeTax(G, playerId);
  if (G.pendingPrePlayEvent) return canConfirmPendingPrePlayEventTarget(G, playerId);
  return canConfirmQueuedTargets(G, playerId);
}

function canConfirmQueuedTargets(G: GameState, playerId: string) {
  const activeResolution = getActiveResolutionToConfirm(G);
  if (!activeResolution) return false;
  const pending = G.pendingAbilities[0];
  if (!pending || pending.playerId !== playerId) return false;
  if (activeResolution.unpaidTaxes?.length) return canConfirmTaxPayment(G, pending);
  if (activeResolution.isPayingCost) return canConfirmCostPayment(G, pending);
  if (isActiveLifeRaidBaseSelection(G)) return false;
  return (
    validateSelectedTargets(G) &&
    canExecuteActionStep(G, pending) &&
    canAffordTargetingTaxes(G, calculateTargetingTaxes(G, pending), pending)
  );
}

function canConfirmPendingPrePlayEventTarget(G: GameState, playerId: string): boolean {
  const pending = G.pendingPrePlayEvent;
  if (!pending || pending.playerId !== playerId) return false;

  const card = findCardById(G, pending.cardId);
  if (!card || !canConfirmNormalPlay(G, pending, card)) return false;

  if (pending.kind === 'revealSelection') return canConfirmPrePlayReveal(G, pending, card);

  const targetId = getValidPrePlayTargetId(G);
  if (!targetId || !resolveCardDefinition(card).prePlayTargetSelection) return false;
  return getAffordablePrePlayTargets(
    G,
    getPlayerField(G, pending.playerId),
    card,
    pending.playerId,
    buildPrePlayTargetAction(card),
    pending.sourceZone,
  ).includes(targetId);
}

function canConfirmPrePlayReveal(
  G: GameState,
  pending: PendingPrePlayEvent,
  card: NonNullable<ReturnType<typeof findCardById>>,
): boolean {
  const selectedCardIds = G.activeResolution?.targets ?? [];
  if (!isPrePlayRevealSelectionValid(G, card, selectedCardIds)) return false;
  return (
    getPrePlayRevealEventApCost(G, card, pending.playerId, selectedCardIds, pending.sourceZone) <=
    getPlayerField(G, pending.playerId).apAvailable
  );
}

function canConfirmCostPayment(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][0]>,
): boolean {
  if (!G.activeResolution?.targets?.length) return false;
  return canAffordCost(
    G,
    pending.ability.cost ?? {},
    pending.sourceCardId,
    pending.playerId,
    G.activeResolution?.targets ?? [],
  );
}

function hasValidConfirmedTargets(
  G: GameState,
  pending: NonNullable<GameState['pendingAbilities'][number]>,
  activeResolution: NonNullable<GameState['activeResolution']>,
): boolean {
  if (!validateSelectedTargets(G)) {
    logger.debug('confirmAbilityTargets returning INVALID from validateSelectedTargets');
    return false;
  }
  if (!revalidateSwitchStateTargets(G, pending, activeResolution.targets ?? [])) {
    logger.debug('confirmAbilityTargets returning INVALID from stale switch-state targets');
    return false;
  }
  return true;
}

function getSidelineProfileWait(
  G: GameState,
  activeResolution: NonNullable<GameState['activeResolution']>,
  pending: NonNullable<GameState['pendingAbilities'][number]>,
): ConfirmAbilityTargetsResult | undefined {
  const action = pending.ability.actions[activeResolution.actionIndex ?? 0];
  if (action?.type !== 'moveToZone' || action.destinationZone !== 'sidelined') return undefined;
  const decision = prepareHandToSidelineEnergyDecision(
    G,
    { discardRestrictions: action.restrictions ?? {} },
    pending.sourceCardId,
    pending.playerId,
    activeResolution.targets,
  );
  if (!decision) return undefined;
  return {
    status: 'WAITING_FOR_INPUT',
    stage: decision.stage ?? 'resolveAbilities',
    playerId: decision.playerId ?? pending.playerId,
  };
}

function confirmPendingPrePlayEventTarget(
  G: GameState,
  playerId: string,
): ConfirmAbilityTargetsResult | undefined {
  const pending = G.pendingPrePlayEvent;
  if (!pending) return undefined;
  if (pending.playerId !== playerId) return { status: 'INVALID' };

  if (pending.kind === 'revealSelection') {
    return confirmPendingPrePlayRevealSelection(G, pending);
  }

  const targetId = getValidPrePlayTargetId(G);
  if (!targetId) return { status: 'INVALID' };

  const card = findCardById(G, pending.cardId);
  if (!card || !resolveCardDefinition(card).prePlayTargetSelection || !canConfirmNormalPlay(G, pending, card))
    return { status: 'INVALID' };
  const field = getPlayerField(G, pending.playerId);
  if (
    !getAffordablePrePlayTargets(
      G,
      field,
      card,
      pending.playerId,
      buildPrePlayTargetAction(card),
      pending.sourceZone,
    ).includes(targetId)
  )
    return { status: 'INVALID' };

  const quote = quotePrePlayEvent(G, card, pending.playerId, targetId, pending.sourceZone);
  const handUse = captureHandUse(G, card, pending.playerId, pending.sourceZone, 'play');
  const { apCost } = quote.cost;
  if (!payPrePlayEventAp(G, pending.playerId, apCost)) return { status: 'INVALID' };

  recordApPayment(G, card.gameCardId, pending.playerId, apCost, 'playCost');

  return playConfirmedPrePlayEvent(G, pending, quote, handUse, targetId);
}

function confirmPendingPrePlayRevealSelection(
  G: GameState,
  pending: PendingPrePlayEvent & { kind: 'revealSelection' },
): ConfirmAbilityTargetsResult {
  const card = findCardById(G, pending.cardId);
  if (!card || !resolveCardDefinition(card).prePlayRevealSelection || !canConfirmNormalPlay(G, pending, card))
    return { status: 'INVALID' };

  const selectedCardIds = G.activeResolution?.targets ?? [];
  if (!isPrePlayRevealSelectionValid(G, card, selectedCardIds)) return { status: 'INVALID' };

  const quote = quotePrePlayRevealEvent(
    G,
    card,
    pending.playerId,
    selectedCardIds,
    pending.sourceZone,
  );
  const handUse = captureHandUse(G, card, pending.playerId, pending.sourceZone, 'play');
  const { apCost } = quote.cost;
  if (!payPrePlayEventAp(G, pending.playerId, apCost)) return { status: 'INVALID' };

  for (const cardId of selectedCardIds) {
    recordPublicReveal(G, cardId, pending.playerId, 'revealEffect', 'onPlayed');
  }
  recordApPayment(G, card.gameCardId, pending.playerId, apCost, 'playCost');

  if (G.activeResolution) {
    G.activeResolution.targets = [];
  }

  return playConfirmedPrePlayEvent(G, pending, quote, handUse);
}

function getActiveResolutionToConfirm(
  G: GameState,
): NonNullable<GameState['activeResolution']> | undefined {
  const activeResolution = G.activeResolution;
  if (!activeResolution?.ability) return undefined;
  return G.pendingAbilities.length > 0 ? activeResolution : undefined;
}

function getSelectedPrePlayTargetId(G: GameState): string | undefined {
  const targets = G.activeResolution?.targets ?? [];
  return targets.length === 1 ? targets[0] : undefined;
}

function getValidPrePlayTargetId(G: GameState): string | undefined {
  const targetId = getSelectedPrePlayTargetId(G);
  return targetId && isSelectedPrePlayTargetValid(G, targetId) ? targetId : undefined;
}

function isSelectedPrePlayTargetValid(G: GameState, targetId: string): boolean {
  const validTargets = G.activeResolution?.validTargets;
  return !validTargets || validTargets.includes(targetId);
}

function isPrePlayRevealSelectionValid(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  selectedCardIds: string[],
): boolean {
  const selection = resolveCardDefinition(card).prePlayRevealSelection;
  if (!selection) return false;

  const minSelection = selection.minSelection ?? 0;
  const maxSelection = selection.maxSelection ?? 16;
  if (selectedCardIds.length < minSelection || selectedCardIds.length > maxSelection) return false;

  const validTargets = getValidPrePlayRevealTargets(
    G,
    card,
    G.pendingPrePlayEvent!.playerId,
    buildPrePlayRevealAction(card),
  );
  return (
    new Set(selectedCardIds).size === selectedCardIds.length &&
    selectedCardIds.every((targetId) => validTargets.includes(targetId))
  );
}

function payPrePlayEventAp(G: GameState, playerId: string, apCost: number): boolean {
  const field = getPlayerField(G, playerId);
  if (apCost > field.apAvailable) return false;
  return payPlayAp(field, apCost);
}

function playConfirmedPrePlayEvent(
  G: GameState,
  pending: PendingPrePlayEvent,
  quote: PlayCostQuote,
  handUse: ReturnType<typeof captureHandUse>,
  targetId?: string,
): ConfirmAbilityTargetsResult {
  lockTurnHistory(G);
  const playResult = playCardLogic(
    G,
    pending.playerId,
    pending.cardId,
    pending.targetZone,
    pending.sourceZone,
    {
      playMode: 'normal',
      handUse,
      apCostPaid: quote.cost.apCost,
      onPlacementCommitted: () => consumeQuotedPlayCostReductions(G, quote),
    },
  );
  G.pendingPrePlayEvent = undefined;

  if (typeof playResult === 'object' && 'status' in playResult) {
    return {
      status: 'WAITING_FOR_INPUT',
      stage: playResult.stage!,
      playerId: playResult.playerId || pending.playerId,
    };
  }

  return resumePrePlayEventResolution(G, pending, targetId);
}

function resumePrePlayEventResolution(
  G: GameState,
  pending: PendingPrePlayEvent,
  targetId?: string,
): ConfirmAbilityTargetsResult {
  const queued = G.pendingAbilities[0];
  if (!queued) {
    G.activeResolution = undefined;
    return { status: 'CONTINUE', initialCount: 0, playerId: pending.playerId };
  }

  G.activeResolution = buildPrePlayContinuationResolution(G, queued, targetId);
  return { status: 'CONTINUE', initialCount: 0, playerId: pending.playerId };
}

function buildPrePlayContinuationResolution(
  G: GameState,
  queued: GameState['pendingAbilities'][number],
  targetId?: string,
): NonNullable<GameState['activeResolution']> {
  return {
    phase: 'CHECKING_COST',
    sourceCardId: queued.sourceCardId,
    playerId: queued.playerId,
    turnPlayerId: resolveTurnPlayerId(G, queued.context, queued.playerId),
    context: queued.context,
    correlationId: queued.context?.correlationId,
    targetHistory: targetId ? [[targetId]] : undefined,
    targets: [],
  };
}

function validateSelectedTargets(G: GameState): boolean {
  const targets = G.activeResolution?.targets || [];
  if (!matchesValidTargetList(G, targets)) return false;

  const pending = G.pendingAbilities[0];
  const action = pending?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  if (!matchesSelectedSidelineProfiles(G, targets, pending, action)) return false;

  return (
    hasRequiredSelectionStat(G, targets) &&
    hasRequiredSelectionEnergy(G, action, targets, pending?.playerId)
  );
}

function matchesValidTargetList(G: GameState, targets: string[]): boolean {
  const validTargets = G.activeResolution?.validTargets;
  return !validTargets || targets.every((targetId) => validTargets.includes(targetId));
}

function matchesSelectedSidelineProfiles(
  G: GameState,
  targets: string[],
  pending: GameState['pendingAbilities'][number] | undefined,
  action:
    | NonNullable<GameState['pendingAbilities'][number]>['ability']['actions'][number]
    | undefined,
): boolean {
  if (!pending || action?.type !== 'moveToZone' || action.destinationZone !== 'sidelined')
    return true;
  return !targets.some((targetId) => {
    const card = findCardById(G, targetId);
    const container = card && findCardContainer(G, targetId);
    return (
      !card ||
      (container?.zone === 'hand' &&
        container.playerId === pending.playerId &&
        !matchesHandToSidelineRestrictions(
          G,
          card,
          action.restrictions,
          pending.sourceCardId,
          pending.playerId,
        ))
    );
  });
}

function hasRequiredSelectionStat(G: GameState, targets: string[]): boolean {
  const pending = G.pendingAbilities[0];
  const action = pending?.ability.actions[G.activeResolution?.actionIndex ?? 0];
  if (pending && !isWithinFieldSelectionStatSum(G, action, targets, pending)) return false;
  if (action?.type !== 'moveToZone' && action?.type !== 'switchState') return true;
  return hasRequiredSelectionStatSum(G, action, targets, pending.playerId, pending.sourceCardId);
}

function setupTaxes(G: GameState, taxesToPay: TargetingTax[], playerId: string): void {
  if (!G.activeResolution) return;
  G.activeResolution.unpaidTaxes = taxesToPay;
  G.activeResolution.isPayingCost = true;
  G.activeResolution.selectedTargets = [...(G.activeResolution.targets || [])];
  G.activeResolution.targets = [];
  G.activeResolution.validTargets = getPendingTaxChoices(
    G,
    playerId,
    G.activeResolution.sourceCardId ?? '',
  );
}

function canConfirmNormalPlay(
  G: GameState,
  pending: PendingPrePlayEvent,
  card: NonNullable<ReturnType<typeof findCardById>>,
): boolean {
  if (getNormalPlayOrigin(G, pending.playerId, pending.cardId) !== pending.sourceZone) return false;
  return (
    canEnterFieldZone(G, card, pending.playerId, pending.targetZone) &&
    canPlayCard(G, getPlayerField(G, pending.playerId), card, pending.playerId, {
      sourceZone: pending.sourceZone,
      ignoreEnergy: false,
      ignoreAp: true,
    }) &&
    checkPlayRestrictions(G, card, pending.playerId, pending.targetZone)
  );
}
