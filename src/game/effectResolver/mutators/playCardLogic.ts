import { resolveCardDefinition,  getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { applyPlayEntryState } from './applyPlayEntryState';
import { appendPlayedCard, captureHandUse, type HandUse } from './playedCardHistory';
import { resolveTurnPhase } from '../../turnPhase';
import type { AbilityTiming, CardType, GameState, ZoneChangeCause } from '@core-types';
import type { CardInstance } from '../../atoms/runtimeCard';
import type { PendingPlayCard } from '../../../types/gameState/resolution/pendingPlayCard';
import { triggerAbilities } from '../logic';
import { canEnterFieldZone, getPlayerField, findCardContainer, conditionsMet } from '../queries';
import { updateEnergyAvailable } from './updateEnergyAvailable';
import { executeActions } from '../execute';
import {
  placeUnitForPlay,
  stagePlayedEvent,
  transferAfterResolution,
} from '../../movement/movement';
import { ResolutionResult } from '../types';
import { syncPassiveStatModifierFieldEffects } from '../passiveFieldEffects';
import { getPlayedAsTypes } from '../queries/getPlayedAsTypes';
import { isCardAbilitiesSuppressed, isCardBaseSuppressed } from '../../selectors/cardRuntime';
import { projectResolvedCardSuppression } from '../../attributes/projectLegacyResolvedAttributes';
import { getEffectiveCardName } from '../queries/getEffectiveCardName';
import { getPlayStateOverride } from '../queries/matchesPlayCostReduction';

const DELAYED_EVENT_TIMINGS: ReadonlySet<AbilityTiming> = new Set([
  'onMainPhaseEnd',
  'onCombatPhaseEnd',
  'onTurnEnd',
]);

export interface PlayCardOptions {
  ignoreCost?: boolean;
  restForDuration?: number;
  playState?: 'active' | 'resting';
  playStateByLine?: PendingPlayCard['playStateByLine'];
  triggerOnPlayed?: boolean;
  destinationZone?: string;
  playMode?: 'normal' | 'effect';
  zoneChangeCause?: ZoneChangeCause;
  apCostPaid?: number;
  originalSourceZone?: string;
  handUse?: HandUse;
  /** Synchronous only; a deferred placement settles in its own move. */
  onPlacementCommitted?: () => void;
}

type RecordedPlayOptions = PlayCardOptions & { handUse: HandUse };

/**
 * Standard logic for playing a card from one zone to another and triggering its abilities.
 * This is a high-level mutator/orchestrator.
 */
export function playCardLogic(
  G: GameState,
  playerId: string,
  cardId: string,
  targetZone: 'frontLine' | 'energyLine' | undefined,
  _sourceZone: string = 'hand',
  options: PlayCardOptions = {},
): boolean | ResolutionResult {
  const source = findCardContainer(G, cardId);
  if (!source || source.playerId !== playerId) return false;
  const card = source.container.find((candidate) => candidate.gameCardId === cardId);
  if (!card || (targetZone && !canEnterFieldZone(G, card, playerId, targetZone))) return false;
  const playedAsTypes = getPlayedAsTypes(G, card, playerId);
  const recordedOptions = resolveRecordedPlayOptions(G, card, playerId, source.zone, options);
  if (resolveCardDefinition(card).type === 'event') {
    return playEventCard(G, playerId, cardId, playedAsTypes, recordedOptions);
  }
  if (!targetZone) return false;
  const effectivePlayState = resolveEffectivePlayState(
    G,
    card,
    playerId,
    targetZone,
    source.zone,
    recordedOptions,
  );
  const restValue = resolveRestValue(effectivePlayState, options.restForDuration);
  return playUnitCard(G, playerId, cardId, targetZone, restValue, playedAsTypes, recordedOptions);
}

function resolveRecordedPlayOptions(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string,
  options: PlayCardOptions,
): RecordedPlayOptions {
  const pending = G.pendingPlayCard?.cardId === card.gameCardId ? G.pendingPlayCard : undefined;
  const handUse =
    options.handUse ??
    pending?.handUse ??
    captureHandUse(
      G,
      card,
      playerId,
      sourceZone,
      resolvePlayMode(options, pending) === 'effect' ? 'effect' : 'play',
    );
  const playStateByLine =
    options.playStateByLine ??
    (pending?.playerId === playerId ? pending.playStateByLine : undefined);
  return { ...options, handUse, playStateByLine };
}

function resolveEffectivePlayState(
  G: GameState,
  card: CardInstance | null,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
  sourceZone: string,
  options: PlayCardOptions,
): 'active' | 'resting' | undefined {
  const fallback = options.playStateByLine?.[targetZone] ?? options.playState;
  if (!card) return fallback;
  return (
    resolveCardPlayStateOverride(G, card, playerId, targetZone) ??
    getPairedPlayStateOverride(G, card, playerId, sourceZone, resolvePlayMode(options)) ??
    fallback
  );
}

function resolvePlayMode(
  options: PlayCardOptions,
  pending?: GameState['pendingPlayCard'],
): 'normal' | 'effect' | undefined {
  if (options.playMode !== undefined) return options.playMode;
  if (options.zoneChangeCause?.category === 'ability') return 'effect';
  return pending?.originalPlayMode ?? pending?.playMode;
}

function getPairedPlayStateOverride(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string,
  playMode?: 'normal' | 'effect',
): 'active' | undefined {
  if (playMode === 'effect') return undefined;
  return getPlayStateOverride(G, card, playerId, sourceZone);
}

function resolveRestValue(playState?: 'active' | 'resting', restForDuration?: number): number {
  if (playState === 'active') return 0;
  if (playState === 'resting') return 1;
  return restForDuration !== undefined ? restForDuration : 1;
}

function resolveCardPlayStateOverride(
  G: GameState,
  card: CardInstance | null | undefined,
  playerId: string,
  targetZone: 'frontLine' | 'energyLine',
): 'active' | 'resting' | undefined {
  if (!card || isCardAbilitiesSuppressed(card, G) || isCardBaseSuppressed(card, G))
    return undefined;

  return resolveCardDefinition(card).playRestrictions?.find(
    (restriction) =>
      restriction.playState &&
      !restriction.cost &&
      (restriction.zone === 'any' || restriction.zone === targetZone) &&
      conditionsMet(G, restriction, card.gameCardId, playerId),
  )?.playState;
}

function finalizePlayedEvent(
  G: GameState,
  cardId: string,
  sourceZone: string,
  options: PlayCardOptions,
  pending: boolean | ResolutionResult,
  triggerOnPlayed: boolean,
) {
  const hasPending = G.pendingAbilities.some((ability) => ability.sourceCardId === cardId);
  if (triggerOnPlayed && (!pending || !hasPending)) {
    cleanupPlayedEvent(G, cardId, sourceZone, options);
  }
}

function playEventCard(
  G: GameState,
  playerId: string,
  cardId: string,
  playedAsTypes: CardType[] | undefined,
  options: RecordedPlayOptions,
): boolean | ResolutionResult {
  const { triggerOnPlayed = true } = options;
  const field = getPlayerField(G, playerId);
  const staged = stagePlayedEvent(G, { cardId, playerId, cause: options.zoneChangeCause });
  if (staged.kind === 'unavailable') return false;
  options.onPlacementCommitted?.();
  const { card: sourceCard, sourceZone } = staged;

  updateEnergyAvailable(G, field, playerId);
  registerDelayedEventAbilities(G, sourceCard, playerId);

  const occurrence = recordPlayedEvent(
    G,
    cardId,
    playerId,
    sourceCard,
    'sidelined',
    sourceZone,
    playedAsTypes,
    options,
  );
  const pending = triggerOnPlayed
    ? triggerOnPlayedAbilities(
        G,
        playerId,
        cardId,
        sourceZone,
        options.destinationZone,
        options.playMode,
        options.zoneChangeCause,
        occurrence,
      )
    : false;
  if (!triggerOnPlayed) {
    cleanupPlayedEvent(G, cardId, sourceZone, options);
  }
  finalizePlayedEvent(G, cardId, sourceZone, options, pending, triggerOnPlayed);
  return pending;
}

function resolvePlayedEventProvenance(
  cardId: string,
  playerId: string,
  playMode?: 'normal' | 'effect',
  provenance?: ZoneChangeCause,
): ZoneChangeCause | undefined {
  if (provenance) return provenance;
  if (playMode === 'effect') return undefined;
  return {
    category: 'rule',
    kind: 'normalPlayCleanup',
    sourceCardId: cardId,
    sourcePlayerId: playerId,
  };
}

function recordPlayedEvent(
  G: GameState,
  cardId: string,
  playerId: string,
  card: CardInstance,
  zone: string,
  sourceZone: string,
  playedAsTypes: CardType[] | undefined,
  options: RecordedPlayOptions,
): number {
  const { apCostPaid, playMode, originalSourceZone, handUse } = options;
  const resolvedApCostPaid =
    apCostPaid ??
    (G.pendingPlayCard?.cardId === cardId ? G.pendingPlayCard.apCostPaid : undefined) ??
    (playMode === 'effect' ? 0 : (resolveCardDefinition(card).apCost ?? 1));

  const resolvedProvenance = resolvePlayedEventProvenance(
    cardId,
    playerId,
    playMode,
    options.zoneChangeCause,
  );

  return appendPlayedCard(G, {
    type: 'playedCard',
    handUse,
    cardId,
    playerId,
    zone,
    cardType: resolveCardDefinition(card).type,
    originalSourceZone: originalSourceZone ?? getOriginalSourceZone(G, cardId, sourceZone),
    phase: resolveTurnPhase(G),
    ...(playedAsTypes && { playedAsTypes }),
    isRaid: false,
    apCostPaid: resolvedApCostPaid,
    ...(resolvedProvenance && { provenance: resolvedProvenance }),
    cardSnapshot: {
      cardNumber: card.cardNumber,
      name: resolveCardDefinition(card).name,
      effectiveName: getEffectiveCardName(G, card, playerId),
      aliases: resolveCardDefinition(card).aliases,
      type: resolveCardDefinition(card).type,
      affinities: resolveCardDefinition(card).affinities,
    },
  });
}

function getOriginalSourceZone(G: GameState, cardId: string, fallback: string): string {
  return G.pendingPlayCard?.cardId === cardId
    ? (G.pendingPlayCard.originalSourceZone ?? G.pendingPlayCard.fromZone ?? fallback)
    : fallback;
}

function cleanupPlayedEvent(
  G: GameState,
  cardId: string,
  sourceZone: string,
  options: PlayCardOptions,
) {
  if (!G.resolution.some((c) => c?.gameCardId === cardId)) {
    return;
  }
  transferAfterResolution(G, {
    cardId,
    destinationZone: options.destinationZone ?? 'sidelined',
    sourceCardId: options.zoneChangeCause?.sourceCardId ?? cardId,
    cause: options.zoneChangeCause ?? getEventCleanupCause(cardId, sourceZone, options.playMode),
  });
}

function getEventCleanupCause(cardId: string, sourceZone: string, playMode?: 'normal' | 'effect') {
  if (sourceZone === 'hand' && playMode === 'normal') {
    return {
      category: 'rule' as const,
      kind: 'normalPlayCleanup' as const,
      sourceCardId: cardId,
    };
  }
  return undefined;
}

function registerDelayedEventAbilities(
  G: GameState,
  sourceCard: CardInstance,
  playerId: string,
): void {
  const delayedAbilities = getPrintedAbilities(sourceCard).filter((ability) =>
    DELAYED_EVENT_TIMINGS.has(ability.timing),
  );
  if (delayedAbilities.length === 0) return;

  for (const ability of delayedAbilities) {
    G.fieldEffects.push({
      type: 'delayedAbility',
      timing: ability.timing,
      abilityId: ability.id,
      ability,
      sourceCard: {
        ...projectResolvedCardSuppression(G, sourceCard, null),
        ...('abilities' in sourceCard && { abilities: [ability] }),
        tempAbilities: [],
      },
      sourceCardId: sourceCard.gameCardId,
      playerId,
      duration: 'turn',
    });
  }
}

function preservePendingPlayState(
  G: GameState,
  cardId: string,
  playerId: string,
  restForDuration: number,
  triggerOnPlayed: boolean,
  options: PlayCardOptions,
): void {
  if (G.pendingPlayCard?.cardId !== cardId || G.pendingPlayCard.playerId !== playerId) return;

  G.pendingPlayCard.resting = restForDuration > 0;
  if (options.playStateByLine) G.pendingPlayCard.playStateByLine = options.playStateByLine;
  G.pendingPlayCard.triggerOnPlayed = triggerOnPlayed;
  G.pendingPlayCard.handUse = options.handUse;
  if (options.apCostPaid !== undefined) {
    G.pendingPlayCard.apCostPaid = options.apCostPaid;
  }
}

function finalizeUnitCardPlacement(
  G: GameState,
  playerId: string,
  movedCard: CardInstance,
  sourceZone: string,
  targetZone: 'frontLine' | 'energyLine',
  restForDuration: number,
  playedAsTypes: CardType[] | undefined,
  options: RecordedPlayOptions,
): number {
  options.onPlacementCommitted?.();
  movedCard.restForDuration = restForDuration;
  applyPlayEntryState(G, movedCard, playerId);
  syncPassiveStatModifierFieldEffects(G, movedCard, playerId);
  updateEnergyAvailable(G, getPlayerField(G, playerId), playerId);
  return recordPlayedEvent(
    G,
    movedCard.gameCardId,
    playerId,
    movedCard,
    targetZone,
    sourceZone,
    playedAsTypes,
    options,
  );
}

function playUnitCard(
  G: GameState,
  playerId: string,
  cardId: string,
  targetZone: 'frontLine' | 'energyLine',
  restForDuration: number,
  playedAsTypes: CardType[] | undefined,
  options: RecordedPlayOptions,
): boolean | ResolutionResult {
  const { triggerOnPlayed = true } = options;
  const placement = placeUnitForPlay(G, {
    cardId,
    playerId,
    destination: targetZone,
    playMode: resolvePlayMode(options) ?? 'normal',
    cause: options.zoneChangeCause,
  });
  if (placement.kind === 'pending') {
    preservePendingPlayState(G, cardId, playerId, restForDuration, triggerOnPlayed, options);
    return placement.resolution;
  }
  if (placement.kind === 'unavailable') return false;
  const occurrence = finalizeUnitCardPlacement(
    G,
    playerId,
    placement.card,
    placement.sourceZone,
    targetZone,
    restForDuration,
    playedAsTypes,
    options,
  );
  if (!triggerOnPlayed) return false;
  return triggerOnPlayedAbilities(
    G,
    playerId,
    cardId,
    placement.sourceZone,
    options.destinationZone,
    resolvePlayMode(options),
    options.zoneChangeCause,
    occurrence,
  );
}

function triggerOnPlayedAbilities(
  G: GameState,
  playerId: string,
  cardId: string,
  sourceZone: string,
  destinationZone?: string,
  playMode?: 'normal' | 'effect',
  zoneChangeCause?: ZoneChangeCause,
  playedCardOccurrence?: number,
): boolean | ResolutionResult {
  const context = {
    ...buildOnPlayedContext(
      G,
      playerId,
      cardId,
      sourceZone,
      destinationZone,
      playMode,
      zoneChangeCause,
    ),
    playedCardOccurrence,
  };
  const pending = G.pendingPlayCard;
  if (pending?.cardId === cardId && pending.onPlayedBatch) {
    pending.onPlayedBatch.push(context);
    return false;
  }
  return triggerAbilities(
    G,
    'onPlayed',
    context,
    G.activeResolution ? undefined : { executeActions },
  );
}

function buildOnPlayedContext(
  G: GameState,
  playerId: string,
  cardId: string,
  sourceZone: string,
  destinationZone?: string,
  playMode?: 'normal' | 'effect',
  zoneChangeCause?: ZoneChangeCause,
) {
  const abilityCause = zoneChangeCause?.category === 'ability';
  return {
    playerId,
    phase: resolveTurnPhase(G),
    turnPlayerId: G.activeResolution?.turnPlayerId ?? playerId,
    triggeringCardId: cardId,
    destinationZone,
    reason: abilityCause || G.activeResolution ? ('ability' as const) : undefined,
    ...(abilityCause ? { causeCardId: zoneChangeCause.sourceCardId } : {}),
    previousZone: sourceZone || (G.activeResolution ? 'resolution' : undefined),
    previousPlayerId: playerId,
    zoneChangeCause: zoneChangeCause ?? getEventCleanupCause(cardId, sourceZone, playMode),
  };
}
