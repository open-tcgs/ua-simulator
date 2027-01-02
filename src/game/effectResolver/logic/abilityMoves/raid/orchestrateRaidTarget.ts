import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { getAllAbilities } from '../../../../selectors/cardRuntime';
import {
  CardInstance,
  GameState,
  INVALID_MOVE,
  ResolutionDecisionToken,
  ZoneChangeCause,
} from '@core-types';
import { ResolutionResult, TriggerContext } from '../../../types';
import { canEnterFieldZone, checkPlayRestrictions, getPlayerField } from '../../../queries';
import { isRaidPrerequisitesMet } from '../../../queries/checkRaidPrerequisites';
import { executeRaid } from './executeRaid';
import { recordRaidPlay } from './recordRaidPlay';
import { findRaidTarget } from './findRaidTarget';
import { captureRaidTriggerState, getRaidTriggerBase } from '../../../queries/getRaidTriggerBase';
import { validateRaidTarget } from './validateRaidTarget';
import {
  prepareRaidPlayedDispatch,
  finalizeRaidResolution,
  shouldBatchRaidTriggers,
} from './finalizeRaidResolution';
import { triggerAbilities } from '../../triggerAbility';
import { finishCurrentAndTryNext } from '../../pendingAbility/utils';
import { settlePendingPlayCardCost } from '../../settlePendingPlayCardCost';
import { updateMovementTracking } from '../../../execute';
import { resolveTurnPhase } from '../../../../turnPhase';
import { hasGrantedRaidTargetAbility } from '@engine/utils';
import { completeEffectRaid, isEffectRaidNameAvailable } from '../../../queries/effectRaid';
import { getPlayedAsTypes } from '../../../queries/getPlayedAsTypes';
import { passesActiveLifeRaidEnergy } from './raidDecision';
import {
  appendPendingSavedActionResult,
  queueNextPendingSavedResultPlay,
} from '../../../../actions/saveActionResult';

function getEffectiveSourceId(G: GameState): string | undefined {
  return G.pendingPlayCard?.isRaid && G.pendingPlayCard.cardId
    ? G.pendingPlayCard.cardId
    : G.activeResolution?.sourceCardId;
}

function cleanupLegacyDeckWindowRaid(G: GameState, playerId: string) {
  const isLegacyDeckWindowRaid =
    !!G.pendingPlayCard?.isRaid && G.activeResolution?.activeDeckWindowId?.startsWith('legacy:');

  if (isLegacyDeckWindowRaid) {
    finishCurrentAndTryNext(G, playerId);
  }
}

function buildRaidOnPlayedContext(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  pendingPlayCard: GameState['pendingPlayCard'],
  playedCardOccurrence: number,
  raidBasePower?: number,
): TriggerContext {
  const playedByAbility = !!G.activeResolution;
  const zoneChangeCause = pendingPlayCard?.zoneChangeCause;
  const turnPlayerId = G.activeResolution?.turnPlayerId ?? G.combatState?.attackerId ?? playerId;

  return {
    playerId,
    turnPlayerId,
    triggeringCardId: sourceCardId,
    completedRaidCardId: sourceCardId,
    playedCardOccurrence,
    raidBasePower,
    phase: resolveTurnPhase(G),
    ...(zoneChangeCause?.category === 'ability'
      ? { causeCardId: zoneChangeCause.sourceCardId }
      : {}),
    ...getRaidOnPlayedProvenance(
      zoneChangeCause,
      pendingPlayCard?.fromZone,
      playerId,
      playedByAbility,
    ),
  };
}

function getRaidOnPlayedProvenance(
  zoneChangeCause: ZoneChangeCause | undefined,
  fromZone: string | undefined,
  playerId: string,
  playedByAbility: boolean,
): Partial<TriggerContext> {
  if (zoneChangeCause) {
    return {
      reason: 'ability',
      previousZone: fromZone ?? 'resolution',
      previousPlayerId: playerId,
      zoneChangeCause,
    };
  }
  return playedByAbility ? { reason: 'ability', previousZone: 'resolution' } : {};
}

function setPendingPlayResultCount(G: GameState, count: number): void {
  if (G.activeResolution) G.activeResolution.lastActionResultCount = count;
}

function hasWhenRaidedOnAbility(card?: CardInstance): boolean {
  if (!card) return false;
  const abilities = getAllAbilities(card);
  return abilities.some((a) => a.timing === 'whenRaidedOn');
}

function fireQueuedWhenRaidedOnTrigger(
  G: GameState,
  playerId: string,
  turnPlayerId: string,
  phase: TriggerContext['phase'],
  sourceCardId: string,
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
      causeCardId: sourceCardId,
      triggeringCardPreviousState: base,
    },
    undefined,
    [base],
    true,
  );
}

function getQueuedRaidTurnPlayerId(
  G: GameState,
  onPlayedContext: TriggerContext,
  playerId: string,
): string {
  return (
    onPlayedContext.turnPlayerId ??
    G.activeResolution?.turnPlayerId ??
    G.combatState?.attackerId ??
    playerId
  );
}

function fireQueuedRaidTriggers(
  G: GameState,
  playerId: string,
  sourceCardId: string,
  onPlayedContext: TriggerContext,
  targetCardPreviousState?: CardInstance,
) {
  const turnPlayerId = getQueuedRaidTurnPlayerId(G, onPlayedContext, playerId);
  const base = getRaidTriggerBase(targetCardPreviousState);
  const observer = prepareRaidPlayedDispatch(G, onPlayedContext, targetCardPreviousState);
  const shouldOrderTriggers = shouldBatchRaidTriggers(
    G,
    observer.context,
    hasWhenRaidedOnAbility(base),
    observer.extraCards,
  );
  const triggerResult =
    shouldOrderTriggers || observer.extraCards.length
      ? triggerAbilities(
          G,
          'onPlayed',
          observer.context,
          undefined,
          observer.extraCards,
          shouldOrderTriggers,
        )
      : triggerAbilities(G, 'onPlayed', onPlayedContext, undefined);
  const raidedOnResult = fireQueuedWhenRaidedOnTrigger(
    G,
    playerId,
    turnPlayerId,
    onPlayedContext.phase,
    sourceCardId,
    base,
  );
  if (typeof triggerResult === 'object' && 'status' in triggerResult) return triggerResult;
  if (typeof raidedOnResult === 'object' && 'status' in raidedOnResult) return raidedOnResult;
  return undefined;
}

function finishQueuedRaid(
  G: GameState,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
  raidCard: CardInstance,
  sourceCardId: string,
  pendingPlayCard: GameState['pendingPlayCard'],
  eventCountBefore: number,
  playedAsTypes: ReturnType<typeof getPlayedAsTypes>,
  targetCardPreviousState?: CardInstance,
  raidBasePower?: number,
): ResolutionResult | 'NEEDS_REPLACEMENT' | typeof INVALID_MOVE {
  const details = { pendingPlayCard, playedAsTypes };
  const playedCardOccurrence = recordQueuedRaidPlay(G, playerId, targetZone, raidCard, details);
  completeEffectRaid(G, raidCard, playerId, pendingPlayCard?.effectRaid);
  updateMovementTracking(G, eventCountBefore, G.turnHistory.events.length);
  const onPlayedContext = buildRaidOnPlayedContext(
    G,
    playerId,
    sourceCardId,
    pendingPlayCard,
    playedCardOccurrence,
    raidBasePower,
  );
  cleanupLegacyDeckWindowRaid(G, playerId);
  const isFromDeckWindow = !!G.activeResolution?.activeDeckWindowId;
  setPendingPlayResultCount(G, 1);

  // The Raid is committed. Retire this placement decision before any trigger
  // dispatch can re-enter the pending-play interrupt and offer the same Raid again.
  const queuedNext = !!pendingPlayCard && queueNextPendingSavedResultPlay(G, pendingPlayCard);
  if (!queuedNext) clearPendingRaidCard(G);

  const triggerResult = fireQueuedRaidTriggers(
    G,
    playerId,
    sourceCardId,
    onPlayedContext,
    targetCardPreviousState,
  );
  if (triggerResult) return triggerResult;

  if (queuedNext) {
    return { status: 'WAITING_FOR_INPUT', stage: 'resolveAbilities', playerId };
  }

  return finalizeRaidResolution(
    G,
    playerId,
    isFromDeckWindow || hasAdvancedRaidProducer(G, pendingPlayCard),
  );
}

function hasAdvancedRaidProducer(G: GameState, pending: GameState['pendingPlayCard']): boolean {
  if (pending?.raidProducerActionIndex === undefined) return pending?.entryMode === 'playOrRaid';
  return (G.activeResolution?.actionIndex ?? 0) > pending.raidProducerActionIndex;
}

function raidSourceZone(pending: GameState['pendingPlayCard']) {
  return pending?.originalSourceZone ?? pending?.fromZone ?? 'resolution';
}

function recordQueuedRaidPlay(
  G: GameState,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
  raidCard: CardInstance,
  details: {
    pendingPlayCard: GameState['pendingPlayCard'];
    playedAsTypes: ReturnType<typeof getPlayedAsTypes>;
  },
): number {
  const { pendingPlayCard, playedAsTypes } = details;
  const playEventStart = G.turnHistory.events.length;
  if (pendingPlayCard?.zoneChangeCause) {
    G.turnHistory.events.push({
      type: 'movedToZone',
      cardId: raidCard.gameCardId,
      playerId,
      from: pendingPlayCard.fromZone ?? 'resolution',
      to: targetZone,
      phase: resolveTurnPhase(G),
      zoneChangeCause: pendingPlayCard.zoneChangeCause,
    });
  }
  const occurrence = recordRaidPlay(G, raidCard, playerId, targetZone, {
    playedAsTypes,
    // A completed Life or effect Raid without a selected-card payment is free.
    apCostPaid: pendingPlayCard?.apCostPaid ?? 0,
    provenance: pendingPlayCard?.zoneChangeCause,
    originalSourceZone: raidSourceZone(pendingPlayCard),
  });
  appendPendingSavedActionResult(G, pendingPlayCard, raidCard.gameCardId, playEventStart);
  return occurrence;
}

function canUseTriggerRaidTargetReplacement(
  G: GameState,
  targetCard: CardInstance | null,
  raidCard: CardInstance | null,
  playerId: string,
): boolean {
  if (G.activeResolution?.ability?.timing !== 'onTrigger') return false;
  if (!raidCard || !targetCard || !isUnraidedBaseTarget(targetCard)) return false;
  return hasGrantedRaidTargetAbility(targetCard, raidCard, { G, playerId, timing: 'onTrigger' });
}

function isUnraidedBaseTarget(card: CardInstance): boolean {
  return (
    !card.isRaided &&
    (resolveCardDefinition(card).raidTargets?.length ?? 0) === 0 &&
    (resolveCardDefinition(card).raidTargetRestrictions?.length ?? 0) === 0
  );
}

type ValidRaidTargetInfo = NonNullable<ReturnType<typeof findRaidTarget>['targetInfo']> & {
  zone: 'frontLine' | 'energyLine';
};

function isValidRaidPlacement(
  targetInfo: ReturnType<typeof findRaidTarget>['targetInfo'],
  playerId: string,
): targetInfo is ValidRaidTargetInfo {
  if (!targetInfo || targetInfo.playerId !== playerId) return false;
  return targetInfo.zone === 'frontLine' || targetInfo.zone === 'energyLine';
}

function failQueuedRaid(G: GameState): typeof INVALID_MOVE {
  setPendingPlayResultCount(G, 0);
  return INVALID_MOVE;
}

function canRaidCardEnterTarget(
  G: GameState,
  raidCard: CardInstance | null,
  playerId: string,
  targetZone: string,
): raidCard is CardInstance {
  return !!raidCard && canEnterFieldZone(G, raidCard, playerId, targetZone);
}

function passesQueuedRaidAdmission(
  G: GameState,
  raidCard: CardInstance,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
): boolean {
  return (
    checkPlayRestrictions(G, raidCard, playerId, targetZone, { playAsRaid: true }) &&
    canRaidCardEnterTarget(G, raidCard, playerId, targetZone)
  );
}

function isRaidTargetValidOrReplaced(
  G: GameState,
  raidCard: CardInstance | null,
  targetCard: CardInstance | null,
  targetInfo: ReturnType<typeof findRaidTarget>['targetInfo'],
  playerId: string,
): boolean {
  return (
    validateRaidTarget(raidCard, targetCard, targetInfo, playerId, { G, playerId }) !==
      INVALID_MOVE || canUseTriggerRaidTargetReplacement(G, targetCard, raidCard, playerId)
  );
}

function clearPendingRaidCard(G: GameState): void {
  if (G.pendingPlayCard?.isRaid) {
    G.pendingPlayCard = undefined;
  }
}

function settlePendingRaidPlayCost(G: GameState, playerId: string, baseCardId: string): boolean {
  if (!G.pendingPlayCard?.isRaid) return true;
  if (settlePendingPlayCardCost(G, playerId, baseCardId)) return true;
  G.pendingPlayCard = undefined;
  return false;
}

function matchesPendingRaidDecision(
  G: GameState,
  expectedDecision: ResolutionDecisionToken | undefined,
): boolean {
  const pendingRaid = G.pendingPlayCard?.isRaid ? G.pendingPlayCard : undefined;
  if (!pendingRaid) return true;
  const currentDecision = pendingRaid.resolutionDecision;
  // Legacy hand-built states may not carry a pending-raid token. Preserve
  // their unguarded move behavior, while requiring an exact token whenever
  // the pending raid has one.
  if (!currentDecision) return !expectedDecision;
  return (
    !!expectedDecision &&
    currentDecision.decisionId === expectedDecision.decisionId &&
    currentDecision.revision === expectedDecision.revision
  );
}

function getValidatedRaidTarget(
  G: GameState,
  playerId: string,
  effectiveSourceId: string,
  targetId: string,
) {
  const target = findRaidTarget(G, effectiveSourceId, targetId);
  if (!target.raidCard || !isRaidPrerequisitesMet(G, target.raidCard, playerId)) return null;
  if (!passesActiveLifeRaidEnergy(G, target.raidCard, playerId, targetId)) return null;
  if (!matchesCapturedEffectRaid(G, target.raidCard, playerId, targetId)) return null;
  if (
    !isRaidTargetValidOrReplaced(G, target.raidCard, target.targetCard, target.targetInfo, playerId)
  ) {
    return null;
  }
  if (!isValidRaidPlacement(target.targetInfo, playerId)) return null;
  if (!passesQueuedRaidAdmission(G, target.raidCard, playerId, target.targetInfo.zone)) return null;
  return {
    raidCard: target.raidCard,
    targetCard: target.targetCard as CardInstance,
    targetCardIndex: target.targetCardIndex,
    zone: target.targetInfo.zone as 'frontLine' | 'energyLine',
  };
}

/** Read-only Raid bases admitted by the same predicate used when executing the move. */
export function getLegalRaidTargetIds(
  G: GameState,
  playerId: string,
  candidateCardId?: string,
): string[] {
  const sourceId = candidateCardId ?? getEffectiveSourceId(G);
  if (!sourceId) return [];
  const field = getPlayerField(G, playerId);
  return [...field.frontLine, ...field.energyLine]
    .map((card) => card.gameCardId)
    .filter((targetId) => !!getValidatedRaidTarget(G, playerId, sourceId, targetId))
    .sort();
}

/**
 * Coordinates the raid targeting logic:
 *   1. Validation of source and target
 *   2. Handling front-line replacement if needed
 *   3. Executing the raid and post-raid triggers
 *   4. Finalizing the resolution step
 */
export function orchestrateRaidTarget(
  G: GameState,
  playerId: string,
  targetId: string,
  turnPlayerId: string,
  expectedDecision?: ResolutionDecisionToken,
): ResolutionResult | 'NEEDS_REPLACEMENT' | typeof INVALID_MOVE {
  if (!matchesPendingRaidDecision(G, expectedDecision)) return INVALID_MOVE;
  const effectiveSourceId = getEffectiveSourceId(G);
  if (!effectiveSourceId) return failQueuedRaid(G);

  const target = getValidatedRaidTarget(G, playerId, effectiveSourceId, targetId);
  if (!target) return failQueuedRaid(G);
  const sourceCardId = effectiveSourceId;
  const { raidCard, targetCard, targetCardIndex, zone: targetZone } = target;
  const field = getPlayerField(G, playerId);

  const pendingPlayCard = G.pendingPlayCard;
  const eventCountBefore = G.turnHistory.events.length;

  if (!settlePendingRaidPlayCost(G, playerId, targetCard.gameCardId)) {
    return failQueuedRaid(G);
  }

  const targetCardPreviousState = captureRaidTriggerState(G, targetCard);

  const playedAsTypes = getPlayedAsTypes(G, raidCard, playerId);
  const raidBasePower = executeRaid(
    G,
    field,
    playerId,
    raidCard,
    targetCard,
    targetZone,
    targetCardIndex,
    sourceCardId,
    turnPlayerId,
  );

  return finishQueuedRaid(
    G,
    playerId,
    targetZone,
    raidCard,
    sourceCardId,
    pendingPlayCard,
    eventCountBefore,
    playedAsTypes,
    targetCardPreviousState,
    raidBasePower,
  );
}

function matchesCapturedEffectRaid(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetId: string,
): boolean {
  const captured = G.pendingPlayCard?.effectRaid;
  if (!captured) return true;
  if ('baseCardId' in captured && targetId !== captured.baseCardId) return false;
  return isEffectRaidNameAvailable(G, card, playerId, captured.nameLimitKey);
}
