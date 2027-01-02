import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import {
  AbilityTiming,
  CardAbility,
  CardInstance,
  Field,
  FieldEffect,
  FieldZone,
  GameState,
} from '@core-types';
import { TriggerContext } from '../../types';
import { getPlayerField, getZoneCards, findCardById } from '../../queries';
import { rawArrayEntries, rawArrayValues, readOwn } from '../../queries/readDraftValue';
import { hasCachedPermanentTrigger } from '../../queries/queryIndexes';
import { ZONES_BY_TIMING } from '../zoneScanConfig';
import { logger } from '@engine/utils';
import { resolvedFieldEffects } from '../../resolvedFieldEffects';

type DelayedAbilityEffect = Extract<FieldEffect, { type: 'delayedAbility' }>;

export interface TriggerCandidate {
  pId: string;
  card: CardInstance;
  delayedAbilityEffect?: DelayedAbilityEffect;
  capturedRaidObserver?: true;
}

function abilityHasTriggerZoneForTiming(
  ability: CardAbility,
  timing: AbilityTiming,
  zone: FieldZone,
): boolean {
  return (
    ability.timing === timing &&
    Array.isArray(ability.triggerZones) &&
    ability.triggerZones.includes(zone)
  );
}

function cardHasTriggerZoneForTiming(
  card: CardInstance,
  timing: AbilityTiming,
  zone: FieldZone,
): boolean {
  const permanentAbilities = readOwn<CardAbility[]>(resolveCardDefinition(card), 'abilities');
  const cachedPermanent = hasCachedPermanentTrigger(permanentAbilities, timing, zone);
  if (cachedPermanent !== undefined) {
    if (cachedPermanent) return true;
  } else {
    const abilities = rawArrayValues<CardAbility>(permanentAbilities);
    if (abilities.some((ability) => abilityHasTriggerZoneForTiming(ability, timing, zone))) {
      return true;
    }
  }
  const tempAbilities = rawArrayValues<CardAbility>(readOwn<object>(card, 'tempAbilities'));
  return tempAbilities.some((ability) => abilityHasTriggerZoneForTiming(ability, timing, zone));
}

const SUPPLEMENTAL_TRIGGER_ZONES: readonly FieldZone[] = ['hand', 'sidelined', 'deck'];

interface ScannedCard {
  card: CardInstance;
  zone: string;
  index: number;
}

function collectDeclaredTriggerZoneCards(
  G: GameState,
  field: Field,
  timing: AbilityTiming,
  zonesAlreadyScanned: readonly string[],
  alreadySeenIds: Set<string>,
): ScannedCard[] {
  const declared: ScannedCard[] = [];
  for (const zone of SUPPLEMENTAL_TRIGGER_ZONES) {
    if (zonesAlreadyScanned.includes(zone)) continue;
    const resolvedTriggerCards = new Set(
      G.fieldEffects.flatMap((effect) =>
        effect.type === 'resolvedAbilityGrant' &&
        abilityHasTriggerZoneForTiming(effect.ability, timing, zone)
          ? [effect.targetCardId]
          : [],
      ),
    );
    // Read the observed field through its normal getter, then inspect the
    // nested zone array by descriptor to avoid drafting every card ability.
    for (const { index, value: card } of rawArrayEntries<CardInstance>(getZoneCards(field, zone))) {
      if (
        !resolvedTriggerCards.has(card.gameCardId) &&
        !cardHasTriggerZoneForTiming(card, timing, zone)
      )
        continue;
      if (alreadySeenIds.has(card.gameCardId)) continue;
      alreadySeenIds.add(card.gameCardId);
      declared.push({ card, zone, index });
    }
  }
  return declared;
}

/**
 * Scans all relevant zones for the given timing and returns a flat list of candidate cards.
 * Also handles injecting the source card if it's not already in the scanned zones.
 */
export function collectTriggerCandidates(
  G: GameState,
  timing: AbilityTiming,
  context: TriggerContext,
  extraCards: CardInstance[] = [],
): TriggerCandidate[] {
  const activePlayerId = context.playerId || '0';
  const opponentPlayerId = activePlayerId === '0' ? '1' : '0';
  const playerIds = getPlayerIdsForTiming(timing, activePlayerId, opponentPlayerId);

  const candidates: TriggerCandidate[] = [];

  for (const pId of playerIds) {
    const field = getPlayerField(G, pId);
    const zonesToScan = ZONES_BY_TIMING[timing] || [];

    const scannedCards = scanPlayerZones(G, pId, zonesToScan, field);
    const seenIds = new Set(scannedCards.map((card) => card.gameCardId));
    // Ability-scoped supplement: cards whose ability declares triggerZones for this timing/zone.
    // Keeps zoneScanConfig narrow; only cards that explicitly opt in via triggerZones are scanned outside BASE_ZONES.
    const supplemental = collectDeclaredTriggerZoneCards(G, field, timing, zonesToScan, seenIds);
    const liveSupplemental = resolveLiveScannedCards(field, supplemental);
    const allScannedCards = [...scannedCards, ...liveSupplemental];
    if (timing === 'onSidelined') {
      logger.debug(`[collectTriggerCandidates] ${timing} for player ${pId}:`, {
        scannedCards: allScannedCards.map((c) => c.gameCardId),
        zonesToScan,
        context,
      });
    }
    const raidObserver = getCapturedRaidObserver(timing, context, pId, extraCards);
    const liveCards = raidObserver
      ? allScannedCards.filter((card) => card.gameCardId !== raidObserver.gameCardId)
      : allScannedCards;
    candidates.push(...liveCards.map((card) => ({ pId, card })));
    if (raidObserver) candidates.push({ pId, card: raidObserver, capturedRaidObserver: true });

    const injected = injectRelevantCards(G, pId, context, allScannedCards, extraCards);
    for (const card of injected) {
      candidates.push({ pId, card });
    }

    candidates.push(...collectDelayedAbilityCandidates(G, timing, pId, activePlayerId));
  }

  return candidates;
}

function getCapturedRaidObserver(
  timing: AbilityTiming,
  context: TriggerContext,
  playerId: string,
  extraCards: CardInstance[],
): CardInstance | undefined {
  if (timing !== 'onPlayed' || playerId !== context.playerId || !context.raidObserverOrigin)
    return undefined;
  const { cardId } = context.raidObserverOrigin;
  return extraCards.find((card) => card.gameCardId === cardId);
}

function getPlayerIdsForTiming(
  timing: AbilityTiming,
  activePlayerId: string,
  opponentPlayerId: string,
): string[] {
  if (timing === 'onOpponentAttackPhaseStart') return [opponentPlayerId];
  // "At the start of your attack phase" is a self-timing, not a global observer timing.
  if (timing === 'onCombatBegin') {
    return [activePlayerId];
  }
  if (
    timing === 'onMainPhaseStart' ||
    timing === 'onAttackPhaseStart' ||
    timing === 'onOwnAbilityDraw'
  ) {
    return [activePlayerId];
  }

  return [activePlayerId, opponentPlayerId];
}

function scanPlayerZones(
  G: GameState,
  pId: string,
  zones: readonly string[],
  field: Field,
): CardInstance[] {
  const scanned: CardInstance[] = [];
  for (const zone of zones) {
    const fieldCards = getZoneCards(field, zone);
    for (const card of fieldCards) if (card) scanned.push(card);
  }
  return scanned;
}

function resolveLiveScannedCards(field: Field, scanned: ScannedCard[]): CardInstance[] {
  const liveZones = new Map<string, CardInstance[]>();
  return scanned.flatMap(({ zone, index }) => {
    let cards = liveZones.get(zone);
    if (!cards) {
      cards = getZoneCards(field, zone);
      liveZones.set(zone, cards);
    }
    const card = cards[index];
    return card ? [card] : [];
  });
}

function injectRelevantCards(
  G: GameState,
  pId: string,
  context: TriggerContext,
  scannedCards: CardInstance[],
  extraCards: CardInstance[],
): CardInstance[] {
  // We only inject for the player who owns the trigger context
  if (pId !== context.playerId) return [];

  const idsToInject = [
    ...new Set([context.sourceCardId, context.triggeringCardId].filter((id): id is string => !!id)),
  ];

  const injected: CardInstance[] = [];

  for (const id of idsToInject) {
    const alreadyScanned = scannedCards.some((c) => c.gameCardId === id);
    if (alreadyScanned) continue;

    const card = extraCards.find((c) => c.gameCardId === id) || findCardById(G, id);
    if (card) {
      injected.push(card);
    }
  }

  return injected;
}

function collectDelayedAbilityCandidates(
  G: GameState,
  timing: AbilityTiming,
  ownerId: string,
  triggerPlayerId: string,
): TriggerCandidate[] {
  return Array.from(resolvedFieldEffects(G, 'delayedAbility'))
    .filter(
      (effect) =>
        effect.timing === timing &&
        effect.playerId === ownerId &&
        (effect.triggerPlayerId === undefined || effect.triggerPlayerId === triggerPlayerId),
    )
    .map((effect) => ({
      pId: effect.playerId,
      card: {
        ...effect.sourceCard,
        abilities: [effect.ability],
        tempAbilities: [],
      },
      delayedAbilityEffect: effect,
    }));
}
