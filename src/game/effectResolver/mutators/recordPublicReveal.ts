import { resolveCardDefinition,  getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import { AbilityTiming, CardInstanceId, GameState } from '@core-types';
import type { CardInstance } from '../../../types/card';
import type { RevealCardSnapshot, RevealEvent } from '../../../types/gameEvent/reveal';
import { getPower } from '../queries/getPower';
import { getEffectiveRequiredEnergy } from '../queries/getEffectiveRequiredEnergy';
import { findCardById } from '../queries/findCardById';
import { queuePublicRevealAbilities } from '../logic/queuePublicRevealAbilities';
import { getPrintedRaidSnapshot } from '@engine/utils';
import { getEffectiveCardName } from '../queries/getEffectiveCardName';
import type { ResolverContext } from '../types';
import { clearRevealedWindowHandEntries } from '../../movement/cardStorage';
import { getPlayerField } from '../queries/getPlayerField';

type PublicRevealReason = 'lifeDamage' | 'trigger' | 'revealEffect';

export type PublicRevealBatchOptions = {
  sourceCardId?: CardInstanceId;
  sourcePlayerId?: string;
  reason?: PublicRevealReason;
  timing?: AbilityTiming;
  deckWindow?: { lookId: string; cards: readonly CardInstance[]; randomChooserId?: string };
  from?: string;
  to?: string;
  turnPlayerId?: string;
  resolverContext?: ResolverContext;
};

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

function buildDeckWindowMetadata(
  card: CardInstance | null,
  deckWindow?: PublicRevealBatchOptions['deckWindow'],
) {
  if (!card || !deckWindow) return undefined;
  return {
    lookId: deckWindow.lookId,
    ...(deckWindow.randomChooserId ? { randomChooserId: deckWindow.randomChooserId } : {}),
    card: { cardNumber: card.cardNumber, name: resolveCardDefinition(card).name, imageSrc: resolveCardDefinition(card).imageSrc },
  };
}

function resolveBatchCard(
  G: GameState,
  cardId: CardInstanceId,
  deckWindow?: PublicRevealBatchOptions['deckWindow'],
): CardInstance | null {
  return (
    deckWindow?.cards.find((candidate) => candidate.gameCardId === cardId) ??
    findCardById(G, cardId)
  );
}

function recordSingleBatchReveal(
  G: GameState,
  cardId: CardInstanceId,
  index: number,
  playerId: string,
  options: PublicRevealBatchOptions,
  firstTimestamp: number,
  batchId: number,
  from?: string,
): void {
  const card = resolveBatchCard(G, cardId, options.deckWindow);
  const cardSnapshot = card ? createRevealCardSnapshot(G, card, playerId) : undefined;
  const deckWindowMeta = buildDeckWindowMetadata(card, options.deckWindow);

  const reveal = {
    cardId,
    playerId,
    timestamp: firstTimestamp + index,
    batchId,
    sourceCardId: options.sourceCardId,
    reason: options.reason,
    timing: options.timing,
  };

  G.lastPublicReveal = reveal;
  if (!options.deckWindow) {
    (G.publicReveals ??= []).push(reveal);
  }
  G.turnHistory.events.push({
    type: 'reveal',
    cardId,
    playerId,
    batchId,
    sourceCardId: options.sourceCardId,
    reason: options.reason,
    timing: options.timing,
    ...(from ? { from } : {}),
    ...(options.to ? { to: options.to } : {}),
    ...(cardSnapshot ? { cardSnapshot } : {}),
    ...(deckWindowMeta ? { deckWindow: deckWindowMeta } : {}),
  });
}

/**
 * Publishes one logical reveal event for a group of cards. It deliberately
 * does not share recordPublicReveal's near-time deduplication: every card in
 * a selected deck-window group must be represented exactly once.
 */
export function recordPublicRevealBatch(
  G: GameState,
  cardIds: readonly CardInstanceId[],
  playerId: string,
  options: PublicRevealBatchOptions = {},
): number | undefined {
  if (cardIds.length === 0) {
    return;
  }

  const batchId = (G.publicRevealBatchSequence = (G.publicRevealBatchSequence ?? 0) + 1);
  const firstTimestamp = Math.max(Date.now(), (G.lastPublicReveal?.timestamp ?? 0) + 1);
  const from = options.from ?? (options.deckWindow ? 'deck' : undefined);
  if (from === 'hand') clearRevealedWindowHandEntries(getPlayerField(G, playerId).hand, cardIds);

  cardIds.forEach((cardId, index) => {
    recordSingleBatchReveal(G, cardId, index, playerId, options, firstTimestamp, batchId, from);
  });
  const cards = cardIds
    .map((cardId) => resolveBatchCard(G, cardId, options.deckWindow))
    .filter((card): card is CardInstance => !!card);
  queuePublicRevealAbilities(G, cards, {
    playerId,
    turnPlayerId: options.turnPlayerId,
    sourceCardId: options.sourceCardId,
    sourcePlayerId: getRevealController(G, options),
    batchId,
    from,
    to: options.to,
    context: options.resolverContext,
  });
  return batchId;
}

function getRevealController(G: GameState, options: PublicRevealBatchOptions): string | undefined {
  return (
    options.sourcePlayerId ??
    options.resolverContext?.resolvingPlayerId ??
    G.activeResolution?.playerId
  );
}

function shouldSkipPublicReveal(G: GameState, cardId: string): boolean {
  return G.lastPublicReveal?.cardId === cardId && Date.now() - G.lastPublicReveal.timestamp < 100;
}

function resolveRevealSource(from?: string, reason?: PublicRevealReason): string | undefined {
  if (from) {
    return from;
  }
  if (reason === 'lifeDamage') {
    return 'life';
  }
  return undefined;
}

function buildPublicRevealHistoryEvent(
  cardId: string,
  playerId: string,
  reason?: PublicRevealReason,
  timing?: AbilityTiming,
  from?: string,
  to?: string,
  cardSnapshot?: RevealCardSnapshot,
  lifeTriggerTypes?: RevealEvent['lifeTriggerTypes'],
): RevealEvent {
  const event: RevealEvent = {
    type: 'reveal',
    cardId,
    playerId,
  };
  if (reason) {
    event.reason = reason;
  }
  if (timing) {
    event.timing = timing;
  }
  if (from) {
    event.from = from;
  }
  if (to) {
    event.to = to;
  }
  if (cardSnapshot) {
    event.cardSnapshot = cardSnapshot;
  }
  if (lifeTriggerTypes?.length) {
    event.lifeTriggerTypes = lifeTriggerTypes;
  }
  return event;
}

function getLifeTriggerTypes(card: CardInstance | null, timing?: AbilityTiming) {
  if (timing !== 'onTrigger' || !card) return undefined;
  const types = getPrintedAbilities(card).flatMap((ability) =>
    ability.timing === 'onTrigger' && ability.triggerType ? [ability.triggerType] : [],
  );
  return [...new Set(types)];
}

/**
 * Records a public reveal for UI and history tracking.
 * Deduplicated from triggerAbilities logic.
 */
export function recordPublicReveal(
  G: GameState,
  cardId: string,
  playerId: string,
  reason?: PublicRevealReason,
  timing?: AbilityTiming,
  from?: string,
  to?: string,
): void {
  if (shouldSkipPublicReveal(G, cardId)) {
    return;
  }

  const timestamp = Math.max(Date.now(), (G.lastPublicReveal?.timestamp ?? 0) + 1);
  const batchId = (G.publicRevealBatchSequence = (G.publicRevealBatchSequence ?? 0) + 1);

  const reveal = { cardId, playerId, timestamp, batchId, reason, timing };
  G.lastPublicReveal = reveal;
  (G.publicReveals ??= []).push(reveal);

  const effectiveFrom = resolveRevealSource(from, reason);
  if (effectiveFrom === 'hand') {
    clearRevealedWindowHandEntries(getPlayerField(G, playerId).hand, [cardId]);
  }
  const card = findCardById(G, cardId);
  const cardSnapshot = card ? createRevealCardSnapshot(G, card, playerId) : undefined;

  G.turnHistory.events.push(
    buildPublicRevealHistoryEvent(
      cardId,
      playerId,
      reason,
      timing,
      effectiveFrom,
      to,
      cardSnapshot,
      getLifeTriggerTypes(card, timing),
    ),
  );
}
