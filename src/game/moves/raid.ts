import { beginMainForAction } from './mainEntry';
import { lockTurnHistory } from '../atoms/history';
import { captureHandUse } from '../effectResolver/mutators/playedCardHistory';
import { getAllAbilities } from '../selectors/cardRuntime';
import { GameState, Field, CardInstance } from '@core-types';
import { isRaidTargetMatch, logger } from '@engine/utils';
import { INVALID_MOVE } from 'boardgame.io/core';
import {
  canPlayCard,
  triggerAbilities,
  EffectResolver,
  isResolutionResult,
} from '../effectResolver';
import { consumeQuotedPlayCostReductions } from '../effectResolver/mutators/consumePlayCostReductions';
import { quotePlayCost, type PlayCostQuote } from '../effectResolver/queries/getEffectivePlayCost';
import { payPlayAp } from '../effectResolver/mutators/payPlayAp';
import {
  captureRaidTriggerState,
  getRaidTriggerBase,
} from '../effectResolver/queries/getRaidTriggerBase';
import { getPlayerField } from '../effectResolver';
import { drainRaidResolution, executeRaid } from '../effectResolver/logic/abilityMoves/raid';
import {
  prepareRaidPlayedDispatch,
  shouldBatchRaidTriggers,
} from '../effectResolver/logic/abilityMoves/raid/finalizeRaidResolution';
import { recordRaidPlay } from '../effectResolver/logic/abilityMoves/raid/recordRaidPlay';
import { recordApPayment } from '../effectResolver/mutators/recordApPayment';
import { getNormalPlayOrigin } from '../effectResolver/queries/normalPlayOrigin';
import { canEnterFieldZone } from '../effectResolver/queries/canEnterFieldZone';
import { resolveTurnPhase } from '../turnPhase';
import { getEffectiveCardName } from '../effectResolver/queries/getEffectiveCardName';
import { getPlayedAsTypes } from '../effectResolver/queries/getPlayedAsTypes';
import { getFrontLineLimit } from '../effectResolver/queries/getFrontLineLimit';
import { requireFrontLineCapacityCorrection } from '../movement/placement';

export type RaidCardArgs = {
  handCardId: string;
  targetCardId: string;
  targetZone: 'frontLine' | 'energyLine';
};

function completeRaidCardPlay(
  G: GameState,
  field: Field,
  playerId: string,
  raidCard: NonNullable<ReturnType<typeof findRaidContext>>['raidCard'],
  targetCard: NonNullable<ReturnType<typeof findRaidContext>>['targetCard'],
  targetZone: 'frontLine' | 'energyLine',
  targetCardIndex: number,
  handCardId: string,
  apCostPaid: number,
  sourceZone: 'hand' | 'removal',
  handUse: ReturnType<typeof captureHandUse>,
) {
  const playedAsTypes = getPlayedAsTypes(G, raidCard, playerId);
  const raidBasePower = executeRaid(
    G,
    field,
    playerId,
    raidCard,
    targetCard,
    targetZone,
    targetCardIndex,
    handCardId,
    playerId,
  );
  const playedCardOccurrence = recordRaidPlay(G, raidCard, playerId, targetZone, {
    handUse,
    originalSourceZone: sourceZone,
    apCostPaid,
    playedAsTypes,
    provenance: {
      category: 'rule',
      sourceCardId: raidCard.gameCardId,
      sourcePlayerId: playerId,
    },
  });
  return {
    raidBasePower,
    playedCardOccurrence,
    previousZone: sourceZone,
    previousPlayerId: playerId,
  };
}

function hasWhenRaidedOnAbility(card?: CardInstance): boolean {
  if (!card) return false;
  const abilities = getAllAbilities(card);
  return abilities.some((a) => a.timing === 'whenRaidedOn');
}

function fireWhenRaidedOnTrigger(
  G: GameState,
  playerId: string,
  turnPlayerId: string,
  phase: ReturnType<typeof resolveTurnPhase>,
  handCardId: string,
  base?: CardInstance,
) {
  if (!base || !hasWhenRaidedOnAbility(base)) {
    return undefined;
  }
  return triggerAbilities(
    G,
    'whenRaidedOn',
    {
      playerId,
      turnPlayerId,
      triggeringCardId: base.gameCardId,
      phase,
      causeCardId: handCardId,
      triggeringCardPreviousState: base,
    },
    [base],
    true,
  );
}

function fireRaidCompletedTriggers(
  G: GameState,
  playerId: string,
  handCardId: string,
  targetCardPreviousState: CardInstance | undefined,
  played: ReturnType<typeof completeRaidCardPlay>,
  deferResolution = false,
) {
  const turnPlayerId = G.activeResolution?.turnPlayerId ?? G.combatState?.attackerId ?? playerId;
  const phase = resolveTurnPhase(G);
  const base = getRaidTriggerBase(targetCardPreviousState);
  const onPlayedContext = {
    playerId,
    turnPlayerId,
    phase,
    triggeringCardId: handCardId,
    completedRaidCardId: handCardId,
    ...played,
  };
  const observer = prepareRaidPlayedDispatch(G, onPlayedContext, targetCardPreviousState);
  const shouldOrderTriggers =
    deferResolution ||
    shouldBatchRaidTriggers(G, observer.context, hasWhenRaidedOnAbility(base), observer.extraCards);
  const pendingResult = triggerAbilities(
    G,
    'onPlayed',
    observer.context,
    observer.extraCards,
    shouldOrderTriggers,
  );
  const raidedOnResult = fireWhenRaidedOnTrigger(
    G,
    playerId,
    turnPlayerId,
    phase,
    handCardId,
    base,
  );

  if (isResolutionResult(pendingResult)) return pendingResult;
  if (isResolutionResult(raidedOnResult)) return raidedOnResult;
  return undefined;
}

function resolveCompletedRaid(
  G: GameState,
  playerId: string,
  handCardId: string,
  targetCardPreviousState: CardInstance | undefined,
  played: ReturnType<typeof completeRaidCardPlay>,
) {
  const triggerResult = fireRaidCompletedTriggers(
    G,
    playerId,
    handCardId,
    targetCardPreviousState,
    played,
  );
  if (triggerResult) return triggerResult;

  return drainRaidResolution(G, playerId);
}

function validateRaidPlay(
  G: GameState,
  field: Field,
  playerId: string,
  raidCard: CardInstance,
  targetCard: CardInstance,
  targetCardId: string,
  targetZone: 'frontLine' | 'energyLine',
  sourceZone: 'hand' | 'removal',
): boolean {
  if (!canEnterFieldZone(G, raidCard, playerId, targetZone)) return false;

  const match = isRaidTargetMatch(raidCard, targetCard, {
    G,
    playerId,
    effectiveName: (candidate) => getEffectiveCardName(G, candidate, playerId),
  });
  logger.debug('isRaidTargetMatch:', match);
  if (!match) return false;

  const playable = canPlayCard(G, field, raidCard, playerId, {
    sourceZone,
    ignoreEnergy: false,
    ignoreAp: false,
    playAsRaid: true,
    raidBaseCardId: targetCardId,
  });
  logger.debug('canPlayCard:', playable);
  return playable;
}

function payRaidCardCost(
  G: GameState,
  field: Field,
  playerId: string,
  raidCard: CardInstance,
  targetCardId: string,
  handCardId: string,
  sourceZone: 'hand' | 'removal',
) {
  const handUse = captureHandUse(G, raidCard, playerId, sourceZone, 'raid', targetCardId);
  const quote = quotePlayCost(G, raidCard, playerId, sourceZone, 'raid', targetCardId);
  const { apCost } = quote.cost;
  if (!payPlayAp(field, apCost)) return undefined;
  recordApPayment(G, handCardId, playerId, apCost, 'playCost');
  return { quote, handUse };
}

export const moves = {
  raidCard: (
    G: GameState,
    playerId: string,
    { handCardId, targetCardId, targetZone }: RaidCardArgs,
  ) => {
    const field = getPlayerField(G, playerId);
    const context = findRaidContext(G, playerId, field, handCardId, targetCardId, targetZone);

    if (!context) {
      logger.debug('raidCard REJECT: card/target mismatch');
      return INVALID_MOVE;
    }

    const { raidCard, targetCard, sourceZone } = context;
    logger.debug('raidCard search:', {
      foundRaid: true,
      foundTarget: true,
      targetCardIndex: context.targetCardIndex,
    });

    if (
      !validateRaidPlay(
        G,
        field,
        playerId,
        raidCard,
        targetCard,
        targetCardId,
        targetZone,
        sourceZone,
      )
    ) {
      return INVALID_MOVE;
    }

    if (beginMainForAction(G, playerId, { type: 'raid', handCardId, targetCardId, targetZone }))
      return { pendingAbilities: true };
    const quote = payRaidCardCost(
      G,
      field,
      playerId,
      raidCard,
      targetCardId,
      handCardId,
      sourceZone,
    );
    if (!quote) return INVALID_MOVE;
    lockTurnHistory(G);
    return finishRaidCardPlay(G, field, playerId, context, quote);
  },

  cancelRaid: (G: GameState) => {
    G.pendingRaidCardId = '';
  },
};

/** Shared, non-mutating legality predicate for legal-action enumeration. */
export function canRaidCard(G: GameState, playerId: string, args: RaidCardArgs): boolean {
  const field = getPlayerField(G, playerId);
  const context = findRaidContext(
    G,
    playerId,
    field,
    args.handCardId,
    args.targetCardId,
    args.targetZone,
  );
  if (!context) return false;

  const { raidCard, targetCard } = context;
  if (
    !validateRaidPlay(
      G,
      field,
      playerId,
      raidCard,
      targetCard,
      args.targetCardId,
      args.targetZone,
      context.sourceZone,
    )
  ) {
    return false;
  }

  const { apCost } = EffectResolver.query.getEffectivePlayCost(
    G,
    raidCard,
    playerId,
    context.sourceZone,
    'raid',
    args.targetCardId,
  );
  return (
    apCost === 0 || field.apLine.filter((card) => card.isAvailable && !card.isUsed).length >= apCost
  );
}

function findRaidContext(
  G: GameState,
  playerId: string,
  field: Field,
  handCardId: string,
  targetCardId: string,
  targetZone: 'frontLine' | 'energyLine',
) {
  const sourceZone = getNormalPlayOrigin(G, playerId, handCardId);
  if (!sourceZone) return null;
  const raidCard = field[sourceZone].find((c) => c.gameCardId === handCardId);
  const zoneCards = field[targetZone] || [];
  const targetCardIndex = zoneCards.findIndex((c) => c.gameCardId === targetCardId);
  if (!raidCard || targetCardIndex === -1) return null;

  return {
    targetZone,
    sourceZone,
    raidCard,
    targetCard: zoneCards[targetCardIndex],
    targetCardIndex,
  };
}

function finishRaidCardPlay(
  G: GameState,
  field: Field,
  playerId: string,
  context: NonNullable<ReturnType<typeof findRaidContext>>,
  payment: { quote: PlayCostQuote; handUse: ReturnType<typeof captureHandUse> },
) {
  const { quote, handUse } = payment;
  const { raidCard, targetCard, targetCardIndex, targetZone, sourceZone } = context;
  const targetCardPreviousState = captureRaidTriggerState(G, targetCard);
  const priorFrontLineLimit =
    targetZone === 'frontLine' ? getFrontLineLimit(G, playerId) : undefined;

  const played = completeRaidCardPlay(
    G,
    field,
    playerId,
    raidCard,
    targetCard,
    targetZone,
    targetCardIndex,
    raidCard.gameCardId,
    quote.cost.apCost,
    sourceZone,
    handUse,
  );

  if (field[targetZone][targetCardIndex]?.gameCardId === raidCard.gameCardId) {
    consumeQuotedPlayCostReductions(G, quote);
  }

  if (priorFrontLineLimit !== undefined) {
    const limit = getFrontLineLimit(G, playerId);
    if (limit < priorFrontLineLimit && field.frontLine.length > limit) {
      // A delayed onPlayed observer can restore capacity before we ask for a removal.
      const triggered = fireRaidCompletedTriggers(
        G,
        playerId,
        raidCard.gameCardId,
        targetCardPreviousState,
        played,
        true,
      );
      return (
        requireFrontLineCapacityCorrection(G, playerId, raidCard.gameCardId) ??
        triggered ??
        drainRaidResolution(G, playerId)
      );
    }
  }
  return resolveCompletedRaid(G, playerId, raidCard.gameCardId, targetCardPreviousState, played);
}
