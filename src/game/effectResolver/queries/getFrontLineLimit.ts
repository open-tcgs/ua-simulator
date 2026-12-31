import { CardInstance, GameState, PlayedCardEvent } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { getPlayerField } from './getPlayerField';
import { conditionsMet } from './conditions';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';
import { matchesRestrictions } from './matchesRestrictions';
import { AbilityAction } from './actionLike';

const DEFAULT_FRONT_LINE_LIMIT = 4;

function getTurnPlayerId(G: GameState, playerId: string): string {
  return G.activeResolution?.turnPlayerId ?? G.playerId ?? playerId;
}

function frontLineLimitActionApplies(
  G: GameState,
  card: CardInstance,
  action: AbilityAction,
  playerId: string,
): action is Extract<AbilityAction, { type: 'modifyFrontLineLimit' }> {
  if (action.type !== 'modifyFrontLineLimit') return false;
  if (!conditionsMet(G, action, card.gameCardId, playerId)) return false;

  const restrictions = getEffectiveRestrictions(G, action, card.gameCardId, playerId);
  return matchesRestrictions(card, restrictions, { G, playerId, sourceCardId: card.gameCardId });
}

function getFrontLineLimitDelta(G: GameState, card: CardInstance, playerId: string): number {
  const turnPlayerId = getTurnPlayerId(G, playerId);
  let delta = 0;
  const abilities = liveEffectAbilities(
    G,
    card,
    { playerId, turnPlayerId },
    {
      route: 'crossCard',
      conditionBasis: 'state',
      selectAction: (action) => action.type === 'modifyFrontLineLimit',
    },
  );
  for (const ability of abilities) {
    for (const action of ability.actions) {
      if (!frontLineLimitActionApplies(G, card, action, playerId)) continue;
      delta += Number(
        getEffectiveActionValue(G, action, card.gameCardId, playerId) ?? action.amount ?? 0,
      );
    }
  }

  return delta;
}

export function getFrontLineLimit(G: GameState, playerId: string): number {
  let delta = 0;
  for (const card of fieldEffectSources(G, playerId, ['frontLine'])) {
    delta += getFrontLineLimitDelta(G, card, playerId);
  }
  return Math.max(0, DEFAULT_FRONT_LINE_LIMIT + delta);
}

export function getFrontLineLimitAfterPlacement(
  G: GameState,
  playerId: string,
  cardId: string,
  swappedCardId?: string,
  entryRestForDuration?: number,
): number {
  return getFrontLineLimit(
    projectFieldCardPlacement(
      G,
      playerId,
      cardId,
      'frontLine',
      swappedCardId,
      entryRestForDuration,
    ),
    playerId,
  );
}

/** Build a read-only view of a possible placement for admission checks. */
export function projectFieldCardPlacement(
  G: GameState,
  playerId: string,
  cardId: string,
  destination: 'frontLine' | 'energyLine',
  swappedCardId?: string,
  entryRestForDuration?: number,
): GameState {
  const field = getPlayerField(G, playerId);
  const sourceZone = findSourceZone(field, cardId);
  if (!sourceZone || sourceZone === destination) return G;

  const sourceContainer = field[sourceZone];
  const sourceIndex = sourceContainer.findIndex((card) => card?.gameCardId === cardId);
  const card = sourceContainer[sourceIndex];
  if (!card) return G;
  const entrant =
    entryRestForDuration === undefined ? card : { ...card, restForDuration: entryRestForDuration };
  const swappedCard = swappedCardId
    ? field[destination].find((occupant) => occupant?.gameCardId === swappedCardId)
    : undefined;
  const remainingSource = [
    ...sourceContainer.slice(0, sourceIndex),
    ...sourceContainer.slice(sourceIndex + 1),
  ];
  const projectedField = withPlacementOverrides(field, {
    [sourceZone]: swappedCard ? [...remainingSource, swappedCard] : remainingSource,
    [destination]: swappedCard
      ? field[destination].map((occupant) => (occupant === swappedCard ? entrant : occupant))
      : [...field[destination], entrant],
  });
  const fieldKey = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  return withPlacementOverrides(G, { [fieldKey]: projectedField });
}

/** Project the entrant and consume only the one-use grants it uses. */
export function projectFieldPlayEntry(
  G: GameState,
  playerId: string,
  cardId: string,
  line: 'frontLine' | 'energyLine',
  restForDuration: number,
  usedGrants: GameState['fieldEffects'],
): GameState {
  const direct = projectFieldCardPlacement(G, playerId, cardId, line, undefined, restForDuration);
  const projected =
    direct === G ? projectUnderCardEntry(G, playerId, cardId, line, restForDuration) : direct;
  if (!usedGrants.length) return projected;
  return withPlacementOverrides(projected, {
    fieldEffects: G.fieldEffects.filter((effect) => !usedGrants.includes(effect)),
  });
}

function projectUnderCardEntry(
  G: GameState,
  playerId: string,
  cardId: string,
  line: 'frontLine' | 'energyLine',
  restForDuration: number,
): GameState {
  const location = findCardContainer(G, cardId);
  if (location?.zone !== 'under' || location.playerId !== playerId || !location.parentCardId) {
    return G;
  }
  const field = getPlayerField(G, playerId);
  const parentZone = findSourceZone(field, location.parentCardId);
  const card = location.container.find((entry) => entry.gameCardId === cardId);
  if (!parentZone || !card) return G;

  const parents = field[parentZone].map((parent) =>
    parent.gameCardId === location.parentCardId
      ? { ...parent, cardsUnder: location.container.filter((entry) => entry.gameCardId !== cardId) }
      : parent,
  );
  const entrants = parentZone === line ? parents : field[line];
  const projectedField = withPlacementOverrides(field, {
    [parentZone]: parents,
    [line]: [...entrants, { ...card, restForDuration }],
  });
  const fieldKey = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  return withPlacementOverrides(G, { [fieldKey]: projectedField });
}

export function projectFieldPlayHistory(G: GameState, event: PlayedCardEvent): GameState {
  return withPlacementOverrides(G, {
    turnHistory: { ...G.turnHistory, events: [...G.turnHistory.events, event] },
  });
}

// Keep the original getter reads observable without probing their descriptors.
function withPlacementOverrides<T extends object>(source: T, overrides: Partial<T>): T {
  return new Proxy(overrides as T, {
    get(target, key) {
      return Object.hasOwn(target, key) ? Reflect.get(target, key) : Reflect.get(source, key);
    },
  });
}

function findSourceZone(
  field: ReturnType<typeof getPlayerField>,
  cardId: string,
):
  | keyof Pick<
      ReturnType<typeof getPlayerField>,
      'frontLine' | 'energyLine' | 'hand' | 'deck' | 'sidelined' | 'removal' | 'life'
    >
  | undefined {
  const zones = [
    'frontLine',
    'energyLine',
    'hand',
    'deck',
    'sidelined',
    'removal',
    'life',
  ] as const;
  return zones.find((zone) => field[zone].some((card) => card?.gameCardId === cardId));
}

export function getFrontLineLimitForProjectedLines(
  G: GameState,
  playerId: string,
  frontLine: FieldLines['frontLine'],
  energyLine: FieldLines['energyLine'],
): number {
  const field = getPlayerField(G, playerId);
  const fieldKey = playerId === G.playerId ? 'playerField' : 'playerTwoField';
  const projected = withPlacementOverrides(field, { frontLine, energyLine });
  return getFrontLineLimit(withPlacementOverrides(G, { [fieldKey]: projected }), playerId);
}

type FieldLines = ReturnType<typeof getPlayerField>;
