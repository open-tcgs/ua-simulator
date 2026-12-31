import { optionalCardDefinition, resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { resolveLineMovementBatch } from '../movement/lineMovementBatch';
import { beginMainForAction, isOpeningMainWindow } from './mainEntry';
import { canUseMovementWindow, setTurnPhase } from '../turnPhase';
import { getNormalPlayOrigin } from '../effectResolver/queries/normalPlayOrigin';
import { CardAbility, CardInstance, Field, GameState } from '@core-types';
import { INVALID_MOVE } from 'boardgame.io/core';
import { canStartAttack, moves as combatMoves } from './combat';
import { moveCard as moveCardInGameState } from '../effectResolver/mutators/moveCard';
import {
  getPlayerField,
  getFrontLineLimit,
  updateEnergyAvailable,
  playCardLogic,
  triggerAbilities,
  moveCard as moveCardWithType,
  conditionsMet,
  canAffordCost,
  payCost,
  EffectResolver,
  ResolutionResult,
} from '../effectResolver';
import { getPlayStateOverride } from '../effectResolver/queries/matchesPlayCostReduction';
import { fieldLineNeedsDisplacement, openDeferredHandPlayOverflow } from '../movement/placement';
import { executeMovement, executeSwap } from '../movement/movement';
import { getFrontLineLimitAfterPlacement } from '../effectResolver/queries/getFrontLineLimit';
import { canEnterFieldZone } from '../effectResolver/queries/canEnterFieldZone';
import { canMoveToFrontLine } from '../effectResolver/queries/checkPlayRestrictions';
import { isMovementRestricted } from '../effectResolver/queries/isMovementRestricted';
import { isImmobileLineMovement } from '../effectResolver/queries/isImmobileLineMovement';
import { canDeclareSnipe, hasEffectiveKeyword } from '../effectResolver/queries/cardKeywords';
import {
  buildPrePlayRevealAction,
  buildPrePlayTargetAction,
  canAffordPrePlayRevealEvent,
  getAffordablePrePlayTargets,
  getValidPrePlayRevealTargets,
} from '../effectResolver/queries/prePlayEvent';
import { recordApPayment } from '../effectResolver/mutators/recordApPayment';
import { consumeQuotedPlayCostReductions } from '../effectResolver/mutators/consumePlayCostReductions';
import { captureHandUse } from '../effectResolver/mutators/playedCardHistory';
import { quotePlayCost } from '../effectResolver/queries/getEffectivePlayCost';
import { payPlayAp } from '../effectResolver/mutators/payPlayAp';
import { canPlayCard, checkPlayRestrictions } from '../effectResolver';
import { lockTurnHistory } from '../atoms';
import {
  getAllAbilities,
  isCardAbilitiesSuppressed,
  isCardBaseSuppressed,
} from '../selectors/cardRuntime';
import { createResolutionDecision } from '../effectResolver/logic/resolutionDecision';

type AttackPhaseContinuation = Extract<
  GameState['postResolutionAction'],
  { type: 'mainPhaseEnd' }
>['next'];

function ruleLineMovementCause(G: GameState) {
  return {
    category: 'rule' as const,
    movementBatchId: `rule-line-${G.turnHistory.events.length}`,
  };
}

export const moves = {
  playToRaid: (G: GameState, cardId: string) => {
    G.pendingRaidCardId = cardId;
  },

  playToLine: (
    G: GameState,
    playerId: string,
    cardId: string,
    line: 'energyLine' | 'frontLine',
  ) => {
    const input = normalPlayInput(G, playerId, cardId, line);
    if (!input) return INVALID_MOVE;
    const { field, sourceZone, card } = input;
    if (
      isOpeningMainWindow(G) &&
      canStartNormalPlay(G, field, card, playerId, line, sourceZone) &&
      beginMainForAction(G, playerId, { type: 'play', cardId, line })
    ) {
      return { pendingAbilities: true };
    }

    const pendingPrePlay = startPrePlayEventIfNeeded(G, field, card, playerId, line, sourceZone);
    if (pendingPrePlay) return pendingPrePlay;

    if (!validatePlay(G, field, card, playerId, line, sourceZone)) {
      return INVALID_MOVE;
    }

    if (
      sourceZone === 'hand' &&
      resolveCardDefinition(card).type !== 'event' &&
      fieldLineNeedsDisplacement(G, field, line, playerId, cardId, 'play')
    ) {
      return openDeferredHandPlayOverflow(G, cardId, playerId, line);
    }
    return commitPlayToLine(G, field, card, playerId, line, sourceZone);
  },

  moveBetweenLines: (
    G: GameState,
    playerId: string,
    cardId: string,
    to: 'frontLine' | 'energyLine',
  ) => {
    if (!canUseMovementWindow(G)) return INVALID_MOVE;
    const field = getPlayerField(G, playerId);
    const from = to === 'frontLine' ? 'energyLine' : 'frontLine';
    const card = field[from].find((c: CardInstance) => c?.gameCardId === cardId);
    if (!card || !canMoveCardBetweenLines(G, playerId, cardId, to)) {
      return INVALID_MOVE;
    }

    const previousPhase = G.turnPhase;
    const couldDraw = G.turnHistory.canApDraw;
    setTurnPhase(G, 'movement');
    const moveResult = executeMovement(G, {
      cardId,
      destination: { zone: to },
      cause: { category: 'rule' },
    });
    if (moveResult.kind === 'moved') {
      (G.turnHistory.cardsMovedBetweenLines ??= []).push(cardId);
      updateEnergyAvailable(G, field, playerId);
      return;
    }
    G.turnPhase = previousPhase;
    G.turnHistory.canApDraw = couldDraw;
    if (moveResult.kind === 'pending') return moveResult.resolution;
    return INVALID_MOVE;
  },

  moveBetweenLinesBatch: (G: GameState, playerId: string, cardIds: string[]) => {
    if (
      !canUseMovementWindow(G) ||
      !Array.isArray(cardIds) ||
      cardIds.length === 0 ||
      new Set(cardIds).size !== cardIds.length
    )
      return INVALID_MOVE;
    const field = getPlayerField(G, playerId);
    for (const cardId of cardIds) {
      const front = field.frontLine.some((card) => card.gameCardId === cardId);
      if (!canMoveCardBetweenLines(G, playerId, cardId, front ? 'energyLine' : 'frontLine'))
        return INVALID_MOVE;
    }
    const result = resolveLineMovementBatch(
      G,
      { cardIds, playerId, removals: [] },
      ruleLineMovementCause(G),
    );
    return typeof result === 'object' && result.status === 'INVALID' ? INVALID_MOVE : result;
  },

  removeFromLine: (
    G: GameState,
    playerId: string,
    cardIndex: number,
    line: 'frontLine' | 'energyLine',
  ) => {
    const field = getPlayerField(G, playerId);
    const lineLimit = line === 'frontLine' ? getFrontLineLimit(G, playerId) : 4;
    if (field[line].length < lineLimit) return INVALID_MOVE;

    const card = field[line][cardIndex];
    if (!card) return INVALID_MOVE;

    moveCardInGameState(G, card.gameCardId, 'removal');
    updateEnergyAvailable(G, field, playerId);
  },

  endMain: (G: GameState, playerId: string, next?: AttackPhaseContinuation) => {
    if (beginMainForAction(G, playerId, { type: 'endMain', next }))
      return { pendingAbilities: true };
    G.postResolutionAction = {
      type: 'mainPhaseEnd',
      playerId,
      status: 'pendingAttackPhaseStart',
      ...(next ? { next } : {}),
    };
    lockTurnHistory(G);
    triggerAbilities(G, 'onMainPhaseEnd', { playerId });
    G.stage = 'combat';

    return { pendingAbilities: true };
  },

  activateMainAbility: (G: GameState, playerId: string, cardId: string, abilityId?: string) => {
    const field = getPlayerField(G, playerId);

    // Find the card on the field, sideline, or removal so activate-main cards
    // with explicit sideline or removal conditions can still reach normal validation.
    const allCards = [
      ...field.frontLine,
      ...field.energyLine,
      ...field.sidelined,
      ...field.removal,
      // Hand-sourced activate-main abilities are legal only when their
      // ability explicitly carries a hand zone condition; canActivateAbility
      // enforces that restriction before the move is queued.
      ...field.hand,
    ];
    const card = allCards.find((c) => c?.gameCardId === cardId);

    if (!card) {
      return INVALID_MOVE;
    }

    const ability = resolveExecutableAbility(G, card, playerId, abilityId);

    if (!ability) {
      return INVALID_MOVE;
    }

    if (beginMainForAction(G, playerId, { type: 'activateMain', cardId, abilityId }))
      return { pendingAbilities: true };
    lockTurnHistory(G);
    const pendingInteractive = triggerAbilities(G, 'activateMain', {
      playerId,
      sourceCardId: cardId,
      specificAbilityId: ability.id,
    });

    updateEnergyAvailable(G, field, playerId);

    return { pendingInteractive };
  },

  attack: (
    G: GameState,
    attackerIndex: number,
    playerId: string,
    _playOrder: string[],
    zone?: 'frontLine' | 'energyLine',
  ) => {
    if (G.stage === 'main') return queueFirstAttack(G, attackerIndex, playerId, zone, 'life');

    lockTurnHistory(G);
    const result = combatMoves.startAttack(G, attackerIndex, playerId, zone);

    if ('invalid' in result && result.invalid) return INVALID_MOVE;

    // Transition to combat
    G.stage = 'combat';

    return result;
  },

  snipeAttack: (
    G: GameState,
    attackerIndex: number,
    playerId: string,
    _playOrder: string[],
    zone?: 'frontLine' | 'energyLine',
  ) => {
    if (G.stage === 'main') return queueFirstAttack(G, attackerIndex, playerId, zone, 'snipe');

    lockTurnHistory(G);
    const result = combatMoves.startSnipeAttack(G, attackerIndex, playerId, zone);

    if ('invalid' in result && result.invalid) return INVALID_MOVE;

    // Transition to combat
    G.stage = 'combat';

    return result;
  },
};

function queueFirstAttack(
  G: GameState,
  attackerIndex: number,
  playerId: string,
  zone: 'frontLine' | 'energyLine' = 'frontLine',
  attackType: 'life' | 'snipe',
) {
  const attacker = getPlayerField(G, playerId)[zone][attackerIndex];
  if (!attacker || !canStartAttack(G, attacker, playerId, zone)) return INVALID_MOVE;
  if (attackType === 'snipe' && !canDeclareSnipe(attacker, G, playerId)) return INVALID_MOVE;
  const result = moves.endMain(G, playerId, {
    type: 'attack',
    cardId: attacker.gameCardId,
    zone,
    attackType,
  });
  const stillOnLine = getPlayerField(G, playerId)[zone].some(
    (card) => card?.gameCardId === attacker.gameCardId,
  );
  return stillOnLine ? result : INVALID_MOVE;
}

/**
 * Internal Validators and Helpers for Main Phase Moves
 */

function checkMoveBetweenLines(
  G: GameState,
  card: CardInstance,
  playerId: string,
  to: 'frontLine' | 'energyLine',
): boolean {
  if (G.turnHistory.cardsMovedBetweenLines?.includes(card.gameCardId)) {
    return false;
  }

  if (isMovementRestricted(G, card, playerId, to)) {
    return false;
  }

  if (!canEnterFieldZone(G, card, playerId, to)) {
    return false;
  }

  if (isImmobileLineMovement(G, card, to)) {
    return false;
  }

  if (to === 'frontLine') {
    return canMoveToFrontLine(G, card, playerId);
  }

  // Effective check so keyword-removal auras block retreats and
  // live passive grants (e.g. raided Step) allow them.
  return hasEffectiveKeyword(card, 'step', G, playerId);
}

/** Shared, non-mutating legality predicate for the public movement move. */
export function canMoveCardBetweenLines(
  G: GameState,
  playerId: string,
  cardId: string,
  to: 'frontLine' | 'energyLine',
): boolean {
  if (!canUseMovementWindow(G)) return false;
  const field = getPlayerField(G, playerId);
  const from = to === 'frontLine' ? 'energyLine' : 'frontLine';
  const card = field[from].find((candidate) => candidate.gameCardId === cardId);
  return !!card && checkMoveBetweenLines(G, card, playerId, to);
}

export function getStepSwapPartners(
  G: GameState,
  playerId: string,
  cardId: string,
): CardInstance[] {
  const field = getPlayerField(G, playerId);
  const source = field.frontLine.find((card) => card.gameCardId === cardId);
  if (
    optionalCardDefinition(source)?.type !== 'character' ||
    !fieldLineNeedsDisplacement(G, field, 'energyLine', playerId, cardId, 'movement') ||
    !canMoveCardBetweenLines(G, playerId, cardId, 'energyLine')
  ) {
    return [];
  }
  return field.energyLine.filter(
    (partner) =>
      resolveCardDefinition(partner).type === 'character' &&
      checkMoveBetweenLines(G, partner, playerId, 'frontLine') &&
      field.frontLine.length <=
        getFrontLineLimitAfterPlacement(G, playerId, partner.gameCardId, cardId),
  );
}

export function swapWithStep(G: GameState, playerId: string, cardId: string, partnerId: string) {
  if (
    !getStepSwapPartners(G, playerId, cardId).some((partner) => partner.gameCardId === partnerId)
  ) {
    return INVALID_MOVE;
  }
  const previousPhase = G.turnPhase;
  const couldDraw = G.turnHistory.canApDraw;
  setTurnPhase(G, 'movement');
  const result = executeSwap(G, {
    cardIds: [cardId, partnerId],
    cause: ruleLineMovementCause(G),
    bufferTriggers: true,
  });
  if (result.kind === 'invalid') {
    G.turnPhase = previousPhase;
    G.turnHistory.canApDraw = couldDraw;
    return INVALID_MOVE;
  }
  (G.turnHistory.cardsMovedBetweenLines ??= []).push(cardId, partnerId);
  return result.resolution;
}

function pendingStepState(G: GameState): GameState | undefined {
  const pending = G.pendingPlayCard;
  const moved = G.turnHistory.cardsMovedBetweenLines;
  if (
    G.stage !== 'pickFieldReplacement' ||
    pending?.placementKind !== 'movement' ||
    pending.fromZone !== 'frontLine' ||
    pending.targetZone !== 'energyLine' ||
    pending.zoneChangeCause?.category !== 'rule'
  ) {
    return;
  }

  // Older pending moves reserved the incoming card before the move was committed.
  if (!moved?.includes(pending.cardId)) return G;

  return {
    ...G,
    turnHistory: {
      ...G.turnHistory,
      cardsMovedBetweenLines: moved.filter((id) => id !== pending.cardId),
    },
  };
}

export function getPendingStepSwapPartners(G: GameState) {
  const state = pendingStepState(G);
  const pending = G.pendingPlayCard;
  if (
    !state ||
    !pending ||
    !canMoveCardBetweenLines(state, pending.playerId, pending.cardId, 'energyLine')
  )
    return;
  return getStepSwapPartners(state, pending.playerId, pending.cardId);
}

export function resolvePendingStepSwap(G: GameState, playerId: string, partnerId: string) {
  const pending = G.pendingPlayCard;
  if (pending?.playerId !== playerId) return INVALID_MOVE;
  const state = pendingStepState(G);
  if (
    !state ||
    !getStepSwapPartners(state, playerId, pending.cardId).some(
      ({ gameCardId }) => gameCardId === partnerId,
    )
  ) {
    return INVALID_MOVE;
  }
  G.turnHistory.cardsMovedBetweenLines = state.turnHistory.cardsMovedBetweenLines;
  G.pendingPlayCard = undefined;
  return (
    swapWithStep(G, playerId, pending.cardId, partnerId) ?? {
      status: 'COMPLETE' as const,
      playerId,
    }
  );
}

function validatePlay(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): boolean {
  if (!canEnterFieldZone(G, card, playerId, line)) {
    return false;
  }

  if (line === 'frontLine' && !canPlayToFrontLine(G, field, card, playerId)) {
    return false;
  }

  if (
    !canPlayCard(G, field, card, playerId, { sourceZone, ignoreEnergy: false, ignoreAp: false })
  ) {
    return false;
  }

  if (!checkPlayRestrictions(G, card, playerId, line)) {
    return false;
  }

  return true;
}

/**
 * Shared, non-mutating legality predicate for a card played directly from
 * hand. Pre-play events validate their own target/reveal prerequisites before
 * any state is created, so enumeration can use the exact same rule.
 */
function normalPlayInput(
  G: GameState,
  playerId: string,
  cardId: string,
  line: 'energyLine' | 'frontLine',
) {
  const field = getPlayerField(G, playerId);
  const sourceZone = getNormalPlayOrigin(G, playerId, cardId);
  if (!sourceZone) return undefined;
  const card = field[sourceZone].find((candidate) => candidate.gameCardId === cardId);
  if (!card) return undefined;
  if (sourceZone === 'hand' && !canPlayFromHandToLine(G, playerId, cardId, line)) return undefined;
  return { field, sourceZone, card };
}

export function canPlayFromHandToLine(
  G: GameState,
  playerId: string,
  cardId: string,
  line: 'energyLine' | 'frontLine',
): boolean {
  const field = getPlayerField(G, playerId);
  const card = field.hand.find((candidate) => candidate.gameCardId === cardId);
  return !!card && canStartNormalPlay(G, field, card, playerId, line, 'hand');
}

export function canStartNormalPlay(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): boolean {
  if (resolveCardDefinition(card).type !== 'event' || (!resolveCardDefinition(card).prePlayRevealSelection && !resolveCardDefinition(card).prePlayTargetSelection)) {
    return validatePlay(G, field, card, playerId, line, sourceZone);
  }

  if (!validatePrePlayEventBasePlay(G, field, card, playerId, line, sourceZone)) return false;
  if (resolveCardDefinition(card).prePlayRevealSelection) {
    const action = buildPrePlayRevealAction(card);
    const validTargets = getValidPrePlayRevealTargets(G, card, playerId, action);
    return canAffordPrePlayRevealEvent(G, field, card, playerId, validTargets, sourceZone);
  }

  const action = buildPrePlayTargetAction(card);
  return getAffordablePrePlayTargets(G, field, card, playerId, action, sourceZone).length > 0;
}

function startPrePlayEventIfNeeded(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): ResolutionResult | typeof INVALID_MOVE | undefined {
  if (resolveCardDefinition(card).type !== 'event') return undefined;

  if (resolveCardDefinition(card).prePlayRevealSelection) {
    return startPrePlayRevealSelection(G, field, card, playerId, line, sourceZone);
  }

  if (!resolveCardDefinition(card).prePlayTargetSelection) return undefined;

  return startPrePlayTargetSelection(G, field, card, playerId, line, sourceZone);
}

function startPrePlayTargetSelection(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): ResolutionResult | typeof INVALID_MOVE {
  if (!validatePrePlayEventBasePlay(G, field, card, playerId, line, sourceZone)) {
    return INVALID_MOVE;
  }

  const action = buildPrePlayTargetAction(card);
  const validTargets = getAffordablePrePlayTargets(G, field, card, playerId, action, sourceZone);
  if (validTargets.length === 0) {
    return INVALID_MOVE;
  }

  G.pendingPrePlayEvent = {
    cardId: card.gameCardId,
    playerId,
    targetZone: line,
    sourceZone,
    kind: 'targetSelection',
  };
  G.activeResolution = {
    phase: 'ITERATING_ACTIONS',
    sourceCardId: card.gameCardId,
    playerId,
    ability: {
      id: `${card.cardNumber}-prePlayTargetSelection`,
      timing: 'onPlayed',
      description: 'Choose a target for this event before paying its AP cost.',
      actions: [action],
    },
    actionIndex: 0,
    targets: [],
    validTargets,
    pendingActions: [action],
    resolutionDecision: createResolutionDecision(),
  };

  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId };
}

function startPrePlayRevealSelection(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): ResolutionResult | typeof INVALID_MOVE {
  if (!validatePrePlayEventBasePlay(G, field, card, playerId, line, sourceZone)) {
    return INVALID_MOVE;
  }

  const action = buildPrePlayRevealAction(card);
  const validTargets = getValidPrePlayRevealTargets(G, card, playerId, action);
  if (!canAffordPrePlayRevealEvent(G, field, card, playerId, validTargets, sourceZone)) {
    return INVALID_MOVE;
  }

  G.pendingPrePlayEvent = {
    cardId: card.gameCardId,
    playerId,
    targetZone: line,
    sourceZone,
    kind: 'revealSelection',
  };
  G.activeResolution = {
    phase: 'ITERATING_ACTIONS',
    sourceCardId: card.gameCardId,
    playerId,
    ability: {
      id: `${card.cardNumber}-prePlayRevealSelection`,
      timing: 'onPlayed',
      description: "Reveal cards from hand before paying this event's AP cost.",
      actions: [action],
    },
    actionIndex: 0,
    targets: [],
    validTargets,
    pendingActions: [action],
    resolutionDecision: createResolutionDecision(),
  };

  return { status: 'WAITING_FOR_INPUT', stage: 'pickAbilityTarget', playerId };
}

function validatePrePlayEventBasePlay(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): boolean {
  if (!canEnterFieldZone(G, card, playerId, line)) return false;

  if (line === 'frontLine' && !canPlayToFrontLine(G, field, card, playerId)) {
    return false;
  }

  if (!canPlayCard(G, field, card, playerId, { sourceZone, ignoreEnergy: false, ignoreAp: true })) {
    return false;
  }

  return checkPlayRestrictions(G, card, playerId, line);
}

function canPlayToFrontLine(
  G: GameState,
  _field: Field,
  card: CardInstance,
  _playerId: string,
): boolean {
  if (resolveCardDefinition(card).type === 'site') {
    return false;
  }
  return !(
    resolveCardDefinition(card).type === 'character' &&
    !isCardAbilitiesSuppressed(card, G) &&
    !isCardBaseSuppressed(card, G) &&
    resolveCardDefinition(card).canMoveToFrontLine === false
  );
}

export function commitHandPlayWithReplacement(
  G: GameState,
  playerId: string,
  cardId: string,
  line: 'frontLine' | 'energyLine',
  beforePlacement: () => void | typeof INVALID_MOVE,
) {
  const field = getPlayerField(G, playerId);
  const card = field.hand.find((candidate) => candidate.gameCardId === cardId);
  if (!card || !validatePlay(G, field, card, playerId, line, 'hand')) return INVALID_MOVE;

  return commitPlayToLine(G, field, card, playerId, line, 'hand', beforePlacement);
}

function commitPlayToLine(
  G: GameState,
  field: Field,
  card: CardInstance,
  playerId: string,
  line: 'frontLine' | 'energyLine',
  sourceZone: 'hand' | 'removal',
  beforePlacement?: () => void | typeof INVALID_MOVE,
) {
  const quote = quotePlayCost(G, card, playerId, sourceZone);
  const handUse = captureHandUse(G, card, playerId, sourceZone, 'play');
  const { apCost: apCostPaid } = quote.cost;
  if (!payPlayAp(field, apCostPaid)) return INVALID_MOVE;
  lockTurnHistory(G);
  recordApPayment(G, card.gameCardId, playerId, apCostPaid, 'playCost');

  const playStateResult = resolvePlayStateRestriction(G, card, playerId, line, sourceZone);
  if (typeof playStateResult === 'object' && 'status' in playStateResult) {
    return playStateResult;
  }

  if (beforePlacement?.() === INVALID_MOVE) return INVALID_MOVE;
  const pendingInteractive = playCardLogic(G, playerId, card.gameCardId, line, sourceZone, {
    playState: playStateResult as 'active' | 'resting' | undefined,
    playMode: 'normal',
    handUse,
    apCostPaid,
    onPlacementCommitted: () => consumeQuotedPlayCostReductions(G, quote),
  });

  finalizePlay(G, field, card.gameCardId, line, pendingInteractive, playerId);

  if (typeof pendingInteractive === 'object' && 'status' in pendingInteractive) {
    return pendingInteractive;
  }

  return { pendingInteractive };
}

function resolvePlayStateRestriction(
  G: GameState,
  card: CardInstance,
  playerId: string,
  line: 'energyLine' | 'frontLine',
  sourceZone: 'hand' | 'removal',
): 'active' | 'resting' | undefined | ResolutionResult {
  const matchingRestriction = resolveCardDefinition(card).playRestrictions?.find(
    (r) =>
      r.playState &&
      (r.zone === 'any' || r.zone === line) &&
      conditionsMet(G, r, card.gameCardId, playerId),
  );

  const fieldOverride = getPlayStateOverride(G, card, playerId, sourceZone);
  if (fieldOverride) return fieldOverride;

  if (!matchingRestriction) {
    return undefined;
  }

  if (matchingRestriction.cost) {
    const canAfford = canAffordCost(G, matchingRestriction.cost, card.gameCardId, playerId);
    if (canAfford) {
      const costResult = payCost(G, matchingRestriction.cost, card.gameCardId, playerId);
      if (typeof costResult === 'object' && 'status' in costResult) {
        return costResult;
      }
      return matchingRestriction.playState;
    }
    return undefined;
  }

  return matchingRestriction.playState;
}

function finalizePlay(
  G: GameState,
  field: Field,
  cardId: string,
  line: 'energyLine' | 'frontLine',
  pendingInteractive: boolean | object | undefined,
  playerId: string,
) {
  updateEnergyAvailable(G, field, playerId);
  G.pendingRaidCardId = '';

  handlePostPlayCleanup(G, field, cardId, line, pendingInteractive);
}

function handlePostPlayCleanup(
  G: GameState,
  field: Field,
  cardId: string,
  line: 'energyLine' | 'frontLine',
  pendingInteractive: boolean | object | undefined,
) {
  if (!pendingInteractive && line === 'frontLine') {
    const playedCard = field.frontLine.find((c) => c.gameCardId === cardId);
    if (playedCard && resolveCardDefinition(playedCard).type === 'event') {
      moveCardWithType(G, cardId, 'sidelined', cardId);
    }
  }
}

function resolveExecutableAbility(
  G: GameState,
  card: CardInstance,
  playerId: string,
  abilityId?: string,
): CardAbility | undefined {
  // Trigger the activateMain ability
  // Default to the first 'activateMain' ability found if no ID provided (legacy support)
  const abilities = getAllAbilities(card, G);
  const ability = abilityId
    ? abilities.find((a: CardAbility) => a.id === abilityId || a.id.startsWith(abilityId))
    : abilities.find((a: CardAbility) => a.timing === 'activateMain');

  if (!ability) {
    return undefined;
  }

  // Ability validation (OPT, costs, conditions)
  if (!EffectResolver.canActivateAbility(G, ability, card.gameCardId, playerId)) {
    return undefined;
  }

  return ability;
}
