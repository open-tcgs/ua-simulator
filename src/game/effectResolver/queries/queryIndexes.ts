import { AbilityTiming, CardAbility, CardInstance, CardInstanceId, FieldZone } from '@core-types';
import { rawArrayEntries, readOwn } from './readDraftValue';

export type ContainerHit =
  | { kind: 'direct'; container: CardInstance[] }
  | { kind: 'under'; parentIndex: number; parentCardId: CardInstanceId };

interface ZoneIndex {
  direct: Map<CardInstanceId, ContainerHit>;
  under: Map<CardInstanceId, ContainerHit>;
}

const zoneIndexes = new WeakMap<object, ZoneIndex>();
const triggerIndexes = new WeakMap<
  object,
  ReadonlyMap<AbilityTiming, ReadonlySet<FieldZone>> | null
>();

function hasDataProperty(value: object, key: PropertyKey): boolean {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return !!descriptor && 'value' in descriptor;
}

function frozenCardId(card: CardInstance | undefined): boolean {
  return (
    !!card &&
    typeof card === 'object' &&
    Object.isFrozen(card) &&
    hasDataProperty(card, 'gameCardId')
  );
}

function frozenCard(card: CardInstance | undefined): boolean {
  if (!frozenCardId(card)) return false;
  if (!card) return false;
  const cardsUnderDescriptor = Object.getOwnPropertyDescriptor(card, 'cardsUnder');
  if (!cardsUnderDescriptor) return !('cardsUnder' in card);
  if (!('value' in cardsUnderDescriptor)) return false;
  const cardsUnder = cardsUnderDescriptor.value as CardInstance[] | undefined;
  return cardsUnder === undefined || frozenUnderCards(cardsUnder);
}

function frozenUnderCards(cardsUnder: CardInstance[]): boolean {
  if (!Array.isArray(cardsUnder) || !Object.isFrozen(cardsUnder)) return false;
  if (!hasDataProperty(cardsUnder, 'length')) return false;
  return rawArrayEntries<CardInstance>(cardsUnder).every(
    ({ index, value }) => hasDataProperty(cardsUnder, String(index)) && frozenCardId(value),
  );
}

export function getFrozenZoneIndex(cards: CardInstance[]): ZoneIndex | undefined {
  const cached = zoneIndexes.get(cards);
  if (cached) return cached;
  if (!isFrozenZone(cards)) return undefined;
  const entries = rawArrayEntries<CardInstance>(cards);
  if (
    !entries.every(({ index, value }) => hasDataProperty(cards, String(index)) && frozenCard(value))
  )
    return undefined;
  const index = buildZoneIndex(cards, entries);
  zoneIndexes.set(cards, index);
  return index;
}

function isFrozenZone(cards: CardInstance[]): boolean {
  return Object.isFrozen(cards) && hasDataProperty(cards, 'length');
}

function buildZoneIndex(
  cards: CardInstance[],
  entries: Array<{ index: number; value: CardInstance }>,
): ZoneIndex {
  const direct = new Map<CardInstanceId, ContainerHit>();
  const under = new Map<CardInstanceId, ContainerHit>();
  for (const { value: card } of entries)
    if (!direct.has(card.gameCardId))
      direct.set(card.gameCardId, { kind: 'direct', container: cards });
  for (const { index, value: card } of entries) {
    const cardsUnder = readOwn<CardInstance[]>(card, 'cardsUnder');
    if (!cardsUnder) continue;
    for (const { value: child } of rawArrayEntries<CardInstance>(cardsUnder)) {
      if (!under.has(child.gameCardId) && !direct.has(child.gameCardId))
        under.set(child.gameCardId, {
          kind: 'under',
          parentIndex: index,
          parentCardId: card.gameCardId,
        });
    }
  }
  return { direct, under };
}

export function getCachedZoneHit(
  cards: CardInstance[],
  cardId: CardInstanceId,
  includeUnder = true,
): ContainerHit | null | undefined {
  const index = getFrozenZoneIndex(cards);
  if (!index) return undefined;
  return index.direct.get(cardId) || (includeUnder ? index.under.get(cardId) : undefined) || null;
}

function frozenTriggerAbility(ability: CardAbility): boolean {
  if (!ability || typeof ability !== 'object' || !Object.isFrozen(ability)) return false;
  if (!hasDataProperty(ability, 'timing')) return false;
  const triggerZonesDescriptor = Object.getOwnPropertyDescriptor(ability, 'triggerZones');
  if (!triggerZonesDescriptor) return !('triggerZones' in ability);
  if (!('value' in triggerZonesDescriptor)) return false;
  const triggerZones = triggerZonesDescriptor.value as FieldZone[] | undefined;
  return triggerZones === undefined || frozenTriggerZones(triggerZones);
}

function frozenTriggerZones(triggerZones: FieldZone[]): boolean {
  return (
    Array.isArray(triggerZones) &&
    Object.isFrozen(triggerZones) &&
    hasDataProperty(triggerZones, 'length') &&
    rawArrayEntries<FieldZone>(triggerZones).every(
      ({ index, value }) =>
        hasDataProperty(triggerZones, String(index)) && typeof value === 'string',
    )
  );
}

export function hasCachedPermanentTrigger(
  abilities: CardAbility[] | undefined,
  timing: AbilityTiming,
  zone: FieldZone,
): boolean | undefined {
  if (!abilities || !Array.isArray(abilities)) return false;
  let index = triggerIndexes.get(abilities);
  if (index === undefined) {
    index = buildTriggerIndex(abilities);
    triggerIndexes.set(abilities, index);
  }
  if (index === null) return undefined;
  return index.get(timing)?.has(zone) ?? false;
}

function buildTriggerIndex(
  abilities: CardAbility[],
): ReadonlyMap<AbilityTiming, ReadonlySet<FieldZone>> | null {
  if (!Object.isFrozen(abilities) || !hasDataProperty(abilities, 'length')) return null;
  const entries = rawArrayEntries<CardAbility>(abilities);
  if (
    !entries.every(
      ({ index, value }) =>
        hasDataProperty(abilities, String(index)) && frozenTriggerAbility(value),
    )
  )
    return null;
  const keys = new Map<AbilityTiming, Set<FieldZone>>();
  for (const { value: ability } of entries) addTriggerAbility(keys, ability);
  return keys;
}

function addTriggerAbility(keys: Map<AbilityTiming, Set<FieldZone>>, ability: CardAbility): void {
  const triggerZones = readOwn<FieldZone[]>(ability, 'triggerZones');
  const abilityTiming = readOwn<AbilityTiming>(ability, 'timing');
  if (!abilityTiming || !triggerZones) return;
  let zones = keys.get(abilityTiming);
  if (!zones) {
    zones = new Set<FieldZone>();
    keys.set(abilityTiming, zones);
  }
  for (const triggerZone of triggerZones) zones.add(triggerZone);
}
