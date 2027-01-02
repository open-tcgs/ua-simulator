import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { appendPlayedCard } from '../effectResolver/mutators/playedCardHistory';
import type { CardInstance, GameState, ZoneChangeCause } from '@core-types';
import type { TransferRaidTopAction } from '../../types/actions/transferRaidTop';
import type { ResolverContext } from '../effectResolver/types';
import { getValidRaidTopTransferTargets } from '../effectResolver/queries/raidTopTransfer';
import { getEffectiveCardName } from '../effectResolver/queries/getEffectiveCardName';
import { transferRaidTop } from '../movement/stacks';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { resolveTurnPhase } from '../turnPhase';
import type { RaidTriggerState } from '../effectResolver/queries/getRaidTriggerBase';
import { prepareRaidPlayedDispatch } from '../effectResolver/logic/abilityMoves/raid/finalizeRaidResolution';

function getSelectedTransferTarget(
  G: GameState,
  action: TransferRaidTopAction,
  sourceCardId: string,
  playerId: string,
): string | undefined {
  const selected = action.chosenTargets ?? [];
  if (selected.length !== 1) return undefined;
  return getValidRaidTopTransferTargets(G, action, sourceCardId, playerId).includes(selected[0])
    ? selected[0]
    : undefined;
}

export function transferRaidTopHandler(
  G: GameState,
  action: TransferRaidTopAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number {
  const selected = getSelectedTransferTarget(G, action, sourceCardId, playerId);
  if (!selected) return 0;
  const result = transferRaidTop(G, selected, sourceCardId, playerId);
  if (!result) return 0;
  const { completed, target, raidTriggers, originZone, turnPlayerId, raidBasePower } = result;
  recordTransferCompletion(
    G,
    completed,
    target,
    raidTriggers,
    originZone,
    sourceCardId,
    playerId,
    turnPlayerId,
    ctx,
    raidBasePower,
  );
  return 1;
}

function recordTransferCompletion(
  G: GameState,
  completed: CardInstance,
  target: CardInstance,
  raidTriggers: RaidTriggerState,
  originZone: string,
  sourceCardId: string,
  playerId: string,
  turnPlayerId: string,
  ctx?: ResolverContext,
  raidBasePower?: number,
): void {
  const phase = resolveTurnPhase(G);
  const zoneChangeCause = {
    category: 'ability' as const,
    sourceCardId,
    sourcePlayerId: playerId,
    sourceAbilityId: ctx?.sourceAbilityId ?? G.activeResolution?.ability?.id,
  };
  const playedCardOccurrence = recordTransferHistory(
    G,
    completed,
    originZone,
    sourceCardId,
    playerId,
    phase,
    zoneChangeCause,
  );
  dispatchTransferTriggers(
    G,
    target,
    raidTriggers,
    originZone,
    sourceCardId,
    playerId,
    turnPlayerId,
    phase,
    zoneChangeCause,
    playedCardOccurrence,
    ctx,
    raidBasePower,
  );
}

function recordTransferHistory(
  G: GameState,
  completed: CardInstance,
  originZone: string,
  sourceCardId: string,
  playerId: string,
  phase: ReturnType<typeof resolveTurnPhase>,
  zoneChangeCause: ZoneChangeCause,
): number {
  G.turnHistory.events.push({
    type: 'movedToZone',
    cardId: sourceCardId,
    playerId,
    from: originZone,
    to: 'frontLine',
    phase,
    zoneChangeCause,
  });
  return appendPlayedCard(G, {
    type: 'playedCard',
    handUse: false,
    cardId: sourceCardId,
    playerId,
    zone: 'frontLine',
    cardType: resolveCardDefinition(completed).type,
    isRaid: true,
    apCostPaid: 0,
    phase,
    originalSourceZone: originZone,
    provenance: zoneChangeCause,
    cardSnapshot: {
      cardNumber: completed.cardNumber,
      name: resolveCardDefinition(completed).name,
      effectiveName: getEffectiveCardName(G, completed, playerId),
      aliases: resolveCardDefinition(completed).aliases,
      type: resolveCardDefinition(completed).type,
      affinities: resolveCardDefinition(completed).affinities,
    },
  });
}

function dispatchTransferTriggers(
  G: GameState,
  target: CardInstance,
  raidTriggers: RaidTriggerState,
  originZone: string,
  sourceCardId: string,
  playerId: string,
  turnPlayerId: string,
  phase: ReturnType<typeof resolveTurnPhase>,
  zoneChangeCause: ZoneChangeCause,
  playedCardOccurrence: number,
  ctx?: ResolverContext,
  raidBasePower?: number,
): void {
  const observer = prepareRaidPlayedDispatch(
    G,
    {
      playerId,
      turnPlayerId,
      phase,
      triggeringCardId: sourceCardId,
      completedRaidCardId: sourceCardId,
      playedCardOccurrence,
      raidBasePower,
      previousZone: originZone,
      previousPlayerId: playerId,
      destinationZone: 'frontLine',
      reason: 'ability',
      zoneChangeCause,
    },
    raidTriggers,
  );
  triggerAbilities(G, 'onPlayed', observer.context, ctx, observer.extraCards, true);
  const whenRaidedOn = {
    playerId,
    turnPlayerId,
    phase,
    triggeringCardId: target.gameCardId,
    causeCardId: sourceCardId,
    triggeringCardPreviousState: raidTriggers.previousTarget,
  };
  triggerAbilities(G, 'whenRaidedOn', whenRaidedOn, ctx, [raidTriggers.previousTarget], true);
}
