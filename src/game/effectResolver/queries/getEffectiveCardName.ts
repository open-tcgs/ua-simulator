import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { getAllAbilities } from '../../selectors/cardRuntime';
import { findCardContainer } from './findCardContainer';
import { getLastKnownCardOwner } from './getLastKnownCardOwner';
import { liveEffectAbilities } from './liveEffectProviders';

const FIELD_ZONES = new Set(['frontLine', 'energyLine']);
const resolvingNames = new WeakMap<GameState, Set<string>>();

export function getActiveCardNameResolutionIds(G: GameState): readonly string[] | undefined {
  const active = resolvingNames.get(G);
  return active ? [...active].sort() : undefined;
}

export function getEffectiveCardName(
  G: GameState,
  card: CardInstance,
  playerId?: string,
  resolvingCardIds: ReadonlySet<string> = new Set(),
): string {
  const cardId = card.gameCardId;
  const active = resolvingNames.get(G);
  if (resolvingCardIds.has(cardId) || active?.has(cardId)) return resolveCardDefinition(card).name;
  return resolveActiveReplacementName(G, card, playerId) ?? resolveCardDefinition(card).name;
}

/**
 * The live replacement name, or undefined when no single name replacement is
 * active. Unlike comparing the effective name with the printed name, this
 * reports a replacement that happens to restore the printed name.
 */
export function getActiveCardNameReplacement(
  G: GameState,
  card: CardInstance,
  playerId?: string,
): string | undefined {
  const cardId = card.gameCardId;
  const active = resolvingNames.get(G);
  if (active?.has(cardId)) return undefined;
  return resolveActiveReplacementName(G, card, playerId);
}

function resolveActiveReplacementName(
  G: GameState,
  card: CardInstance,
  playerId?: string,
): string | undefined {
  const cardId = card.gameCardId;
  const active = resolvingNames.get(G);
  if (!hasNameReplacementMetadata(G, card)) return undefined;

  const ownerContext = resolveNameOwner(G, cardId, playerId);
  if (!ownerContext) return undefined;

  const controller = ownerContext.playerId;
  const guard = active ?? new Set<string>();
  resolvingNames.set(G, guard);
  guard.add(cardId);
  try {
    return resolveReplacementName(G, card, controller, ownerContext.zone);
  } finally {
    cleanupNameGuard(G, active, guard, cardId);
  }
}

function hasNameReplacementMetadata(G: GameState, card: CardInstance): boolean {
  return getAllAbilities(card, G).some((ability) => ability.nameReplacement !== undefined);
}

type NameOwnerContext = { playerId: string; zone: string };

/**
 * Resolves ownership from the card's actual zone. Transient resolution data is
 * allowed to use the caller's explicit owner only when its persisted owner is
 * unavailable; the active seat is never treated as a universal owner.
 */
function resolveNameOwner(
  G: GameState,
  cardId: string,
  explicitOwner?: string,
): NameOwnerContext | undefined {
  const container = findCardContainer(G, cardId);
  const nestedOwner = findNestedUnderOwner(G, cardId);
  if (nestedOwner && (!container || isTransientZone(container.zone))) return nestedOwner;
  const persistentOwner = getPersistentOwner(G, container);
  if (persistentOwner) return persistentOwner;

  const deckOwner = getDeckWindowOwner(G, cardId);
  if (deckOwner) return deckOwner;

  return getTransientOwner(G, cardId, container?.zone, explicitOwner);
}

function getPersistentOwner(
  G: GameState,
  container: ReturnType<typeof findCardContainer>,
): NameOwnerContext | undefined {
  if (!container) return undefined;
  const persistent =
    FIELD_ZONES.has(container.zone) ||
    container.zone === 'under' ||
    isPersistentZone(container.zone);
  return persistent && isKnownOwner(G, container.playerId)
    ? { playerId: container.playerId, zone: container.zone }
    : undefined;
}

function getDeckWindowOwner(G: GameState, cardId: string): NameOwnerContext | undefined {
  const window = Object.values(G.activeResolution?.deckWindows ?? {}).find((entry) =>
    entry.cards.some((candidate) => candidate.gameCardId === cardId),
  );
  const playerId = window?.deckOwnerId;
  return playerId && isKnownOwner(G, playerId) ? { playerId, zone: 'deckWindow' } : undefined;
}

function getTransientOwner(
  G: GameState,
  cardId: string,
  zone: string | undefined,
  explicitOwner?: string,
): NameOwnerContext | undefined {
  if (zone === 'revealed') return makeOwnerContext(G, explicitOwner, zone);
  if (zone === 'resolution') {
    return makeOwnerContext(G, getResolutionOwner(G, cardId) ?? explicitOwner, zone);
  }
  return makeOwnerContext(G, explicitOwner, 'transient');
}

function makeOwnerContext(
  G: GameState,
  playerId: string | undefined,
  zone: string,
): NameOwnerContext | undefined {
  return playerId && isKnownOwner(G, playerId) ? { playerId, zone } : undefined;
}

function isTransientZone(zone: string): boolean {
  return zone === 'revealed' || zone === 'resolution' || zone === 'deckWindow';
}

function isKnownOwner(G: GameState, playerId: string): boolean {
  return playerId === G.playerId || playerId === (G.playerTwoId ?? '1');
}

function findNestedUnderOwner(G: GameState, cardId: string): NameOwnerContext | undefined {
  const fields = [
    { field: G.playerField, playerId: G.playerId },
    { field: G.playerTwoField, playerId: G.playerTwoId ?? '1' },
  ];
  for (const { field, playerId } of fields) {
    if (!playerId || !isKnownOwner(G, playerId)) continue;
    for (const zone of ['frontLine', 'energyLine', 'sidelined', 'removal'] as const) {
      if (field[zone].some((card) => containsNestedCard(card, cardId))) {
        return { playerId, zone: 'under' };
      }
    }
  }
  return undefined;
}

function containsNestedCard(card: CardInstance, cardId: string): boolean {
  return (card.cardsUnder ?? []).some(
    (nested) => nested.gameCardId === cardId || containsNestedCard(nested, cardId),
  );
}

function isPersistentZone(zone: string): boolean {
  return ['hand', 'deck', 'sidelined', 'life', 'removal'].includes(zone);
}

export function getResolutionOwner(G: GameState, cardId: string): string | undefined {
  const pending =
    G.pendingAbilities.find((entry) => entry.sourceCardId === cardId) ||
    G.triggerBuffer.find((entry) => entry.sourceCardId === cardId);
  if (pending?.playerId) return pending.playerId;
  if (G.activeResolution?.sourceCardId === cardId && G.activeResolution.playerId) {
    return G.activeResolution.playerId;
  }
  return getLastKnownCardOwner(G, cardId);
}

function cleanupNameGuard(
  G: GameState,
  active: Set<string> | undefined,
  guard: Set<string>,
  cardId: string,
): void {
  guard.delete(cardId);
  if (!active && guard.size === 0) resolvingNames.delete(G);
}

function resolveReplacementName(
  G: GameState,
  card: CardInstance,
  controller: string,
  zone: string,
): string | undefined {
  const onField = FIELD_ZONES.has(zone);
  const replacements = new Set<string>();
  const abilities = liveEffectAbilities(
    G,
    card,
    { playerId: controller },
    {
      route: onField ? 'self' : 'intrinsic',
      selectAbility: (ability) =>
        ability.timing === 'continuous' &&
        !!ability.nameReplacement &&
        (onField || ability.nameReplacement.intrinsic === true),
    },
  );
  for (const ability of abilities) {
    const name = ability.nameReplacement?.name.trim();
    if (name) replacements.add(name);
  }
  return replacements.size === 1 ? [...replacements][0]! : undefined;
}
