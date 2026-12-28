import type { Ctx } from 'boardgame.io';
import { INVALID_MOVE } from 'boardgame.io/core';
import { produce } from 'immer';
import { projectPlayerView } from '../createGame';
import { moves as mainMoves } from '../moves/main';
import { drawAtTurnStart } from '../moves/start';
import type { CardDefinition, CardInstance, CardInstanceId } from '../../types/card/publicTypes';
import { getAbilityInstanceId } from '../../types/card/abilityIdentity';
import { CardInstanceRuntimeFieldsSchema } from '../../types/card/schemas';
import type { CardLocation } from '../../types/gameState/cardRegistry';
import { FieldZoneSchema, type FieldZone } from '../../types/gameState/field';
import {
  LeanCardSchema,
  type LeanCardEntry,
  type LeanCardState,
} from '../../types/gameState/leanCardState';
import type { GameState } from '../../types/gameState/state';
import type { CardDefinitionLookup } from '../selectors/cardDefinitionResolver';
import { normalizeCardRegistry } from './cardRegistry';
import type { MovementRequest } from './contracts';
import { executeMovement } from './movement';
import { bindLeanCardAccess, type LeanCardMatch } from './leanCardAccess';
import { bindLeanZoneStorage } from './leanZoneStorage';

type Ids = (CardInstanceId | null)[];
type CardView = (id: CardInstanceId) => CardInstance;
const runtimeFields = new Set<PropertyKey>([
  ...Object.keys(CardInstanceRuntimeFieldsSchema.shape),
  'cardsUnder',
]);
const fieldZones = FieldZoneSchema.options;

function definitionFor(lookup: CardDefinitionLookup, cardNumber: string): Readonly<CardDefinition> {
  const definition = lookup(cardNumber);
  if (!definition) throw new Error('Missing lean card definition: ' + cardNumber);
  return definition;
}

/** Converts an opening state once. The move path does not call this function. */
export function createLeanCardState(state: GameState, lookup: CardDefinitionLookup): LeanCardState {
  const {
    cardRegistryVersion: version,
    cardCopies,
    cardsById,
    activeResolution,
    ...rest
  } = normalizeCardRegistry(state);
  if (version !== 1 || cardCopies || activeResolution?.deckWindows)
    throw new Error('The lean move slice requires unique cards outside deck windows');
  const entries = Object.entries(cardsById).map(([id, { card, location }]) => {
    definitionFor(lookup, card.cardNumber);
    return [id, { card: LeanCardSchema.parse(card), location }] as const;
  });
  return {
    ...structuredClone({ ...rest, activeResolution }),
    leanCardStateVersion: 1,
    cardsById: Object.fromEntries(entries),
  };
}

function toIndex(key: PropertyKey): number | undefined {
  return typeof key === 'string' && /^(0|[1-9]\d*)$/.test(key) ? Number(key) : undefined;
}

/** Array reads expose only the requested cards. CardStorage operations edit IDs directly. */
function zoneView(read: () => Ids, cardView: CardView): CardInstance[] {
  const cardAt = (index: number) => {
    const id = read()[index];
    return id == null ? undefined : cardView(id);
  };
  const hasIndex = (index: number) => read()[index] != null;
  return new Proxy<CardInstance[]>([], {
    get(target, key, receiver) {
      if (key === 'length') return read().length;
      const index = toIndex(key);
      return index === undefined ? Reflect.get(target, key, receiver) : cardAt(index);
    },
    has(target, key) {
      const index = toIndex(key);
      return index === undefined ? Reflect.has(target, key) : hasIndex(index);
    },
    getOwnPropertyDescriptor(target, key) {
      if (key === 'length')
        return { ...Reflect.getOwnPropertyDescriptor(target, key)!, value: read().length };
      const index = toIndex(key);
      return index === undefined
        ? Reflect.getOwnPropertyDescriptor(target, key)
        : hasIndex(index)
          ? { configurable: true, enumerable: true, writable: true, value: cardAt(index) }
          : undefined;
    },
    ownKeys() {
      return ['length', ...read().flatMap((id, index) => (id == null ? [] : [String(index)]))];
    },
    set() {
      throw new Error('Use CardStorage to change lean zone membership');
    },
    deleteProperty() {
      throw new Error('Use CardStorage to change lean zone membership');
    },
  });
}

function printedAbilities(definition: Readonly<CardDefinition>, id: CardInstanceId) {
  return (definition.abilities ?? []).map((ability, index) => ({
    ...ability,
    id: getAbilityInstanceId(id, ability.id, index),
  }));
}

/** Run a migrated operation over lean state. Rules share the existing CardAccess/CardStorage
 * entry points through move-scoped views. The views are never returned as state. */
export function applyLeanCardMove<Result>(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  move: (view: GameState) => Result,
): { state: LeanCardState; result: Result } {
  let result!: Result;
  const next = produce(state, (draft) => {
    const view = new LeanMoveView(draft, lookup);
    result = move(view.view);
    if (result === INVALID_MOVE) return;
    if (
      draft.activeResolution &&
      'deckWindows' in draft.activeResolution &&
      draft.activeResolution.deckWindows !== undefined
    )
      throw new Error('Deck windows are outside the lean move slice');
    view.verifyMembership();
  });
  return { state: result === INVALID_MOVE ? state : next, result };
}

export function drawLeanCard(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  playerId: string,
  turn: number,
) {
  return applyLeanCardMove(state, lookup, (view) => drawAtTurnStart(view, playerId, turn));
}

export function playLeanCardToLine(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  playerId: string,
  cardId: CardInstanceId,
  zone: 'frontLine' | 'energyLine',
) {
  return applyLeanCardMove(state, lookup, (view) =>
    mainMoves.playToLine(view, playerId, cardId, zone),
  );
}

export function moveLeanCardBetweenLines(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  playerId: string,
  cardId: CardInstanceId,
  zone: 'frontLine' | 'energyLine',
) {
  return applyLeanCardMove(state, lookup, (view) =>
    mainMoves.moveBetweenLines(view, playerId, cardId, zone),
  );
}

export function moveLeanCardToZone(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  request: MovementRequest,
) {
  return applyLeanCardMove(state, lookup, (view) => executeMovement(view, request));
}

export function readLeanCardState<Result>(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  read: (view: GameState) => Result,
): Result {
  return read(new LeanMoveView(state, lookup).view);
}

export function projectLeanPlayerView(
  state: LeanCardState,
  lookup: CardDefinitionLookup,
  ctx: Ctx,
  playerID: string | null,
): GameState {
  // Materialize the facade only if legacy effect projection needs a mutable clone.
  const projected = readLeanCardState(state, lookup, (G) =>
    projectPlayerView({ G, ctx, playerID }, (view) => JSON.parse(JSON.stringify(view))),
  );
  return JSON.parse(JSON.stringify(projected));
}

class LeanMoveView {
  private readonly views = new Map<CardInstanceId, CardInstance>();
  private readonly locations = new Map<CardInstanceId, CardLocation | null>();
  private readonly buckets = new Map<string, CardInstance[]>();
  private readonly membership = new Map<CardInstanceId, Map<string, number>>();
  readonly view: GameState;

  constructor(
    private readonly state: LeanCardState,
    private readonly lookup: CardDefinitionLookup,
  ) {
    this.view = this.createGameView();
    bindLeanCardAccess(this.view, (id) => this.find(id));
  }

  private entry(id: CardInstanceId): LeanCardEntry {
    if (!Object.hasOwn(this.state.cardsById, id)) throw new Error('Unknown lean card: ' + id);
    return this.state.cardsById[id];
  }

  private field(playerId: '0' | '1') {
    return playerId === '0' ? this.state.playerField : this.state.playerTwoField;
  }

  private idsAt(location: CardLocation): Ids {
    switch (location.kind) {
      case 'field':
        return this.field(location.playerId)[location.zone];
      case 'resolution':
        return this.state.resolution;
      case 'attached':
        return (this.entry(location.parentId).card.cardsUnder ??= []);
      case 'deckWindow':
        throw new Error('Deck windows are outside the lean move slice');
    }
  }

  private updateBucket(location: CardLocation, edit: (ids: Ids) => Ids): CardInstance[] {
    const ids = this.idsAt(location);
    const previous = countCardIds(ids);
    const removed = edit(ids);
    const present = countCardIds(ids);
    for (const id of new Set([...previous.keys(), ...present.keys()])) {
      const count = present.get(id) ?? 0;
      if (count !== (previous.get(id) ?? 0)) this.updateMembership(id, location, count);
    }
    const cards = new Array<CardInstance>(removed.length);
    removed.forEach((id, index) => {
      if (id != null) cards[index] = this.cardView(id);
    });
    return cards;
  }

  private updateMembership(id: CardInstanceId, location: CardLocation, count: number) {
    const row = this.entry(id);
    const recordedKey = locationKey(row.location);
    const key = locationKey(location);
    const owners = this.membership.get(id) ?? new Map([[recordedKey, 1]]);
    if (count === 0) {
      owners.delete(key);
      if (recordedKey === key) this.locations.set(id, null);
    } else {
      owners.set(key, count);
      if (recordedKey !== key) row.location = location;
      this.locations.set(id, location);
    }
    this.membership.set(id, owners);
  }

  verifyMembership() {
    for (const [id, owners] of this.membership) {
      if (owners.size !== 1 || owners.get(locationKey(this.entry(id).location)) !== 1)
        throw new Error('Lean move did not leave one authoritative location for ' + id);
    }
  }

  private bucket(location: CardLocation): CardInstance[] {
    const key = locationKey(location);
    const existing = this.buckets.get(key);
    if (existing) return existing;
    const cards = zoneView(
      () => this.idsAt(location),
      (id) => this.cardView(id),
    );
    bindLeanZoneStorage(cards, {
      insert: (incoming, index) => {
        const additions = Array.from(incoming, (card) => this.cardId(card));
        this.updateBucket(location, (ids) => {
          ids.splice(index ?? ids.length, 0, ...additions);
          return [];
        });
      },
      remove: (index, count) => this.updateBucket(location, (ids) => ids.splice(index, count)),
      replaceAt: (index, card) => {
        const id = this.cardId(card);
        this.updateBucket(location, (ids) => {
          while (ids.length < index) ids.push(null);
          ids[index] = id;
          return [];
        });
      },
    });
    this.buckets.set(key, cards);
    return cards;
  }

  private cardId(card: CardInstance | null | undefined): CardInstanceId | null {
    if (!card) return null;
    const id = card.gameCardId;
    if (this.views.get(id) !== card)
      throw new Error('The lean move slice only relocates its own card views');
    return id;
  }

  private replace(location: CardLocation, cards: CardInstance[]) {
    if (this.bucket(location) === cards) return;
    const ids = Array.from(cards, (card) => this.cardId(card));
    this.updateBucket(location, (current) => {
      current.splice(0, current.length, ...ids);
      return [];
    });
  }

  private cardView(id: CardInstanceId): CardInstance {
    const existing = this.views.get(id);
    if (existing) return existing;
    const runtime = this.entry(id).card;
    let printed: Readonly<CardDefinition> | undefined;
    const definition = () => (printed ??= definitionFor(this.lookup, runtime.cardNumber));
    const attachment = { kind: 'attached', parentId: id } as const;
    let abilities: ReturnType<typeof printedAbilities> | undefined;
    const read = (key: PropertyKey): unknown => {
      if (typeof key === 'symbol') return undefined;
      if (key === 'cardsUnder') return runtime.cardsUnder && this.bucket(attachment);
      if (runtimeFields.has(key)) return Reflect.get(runtime, key);
      if (key === 'abilities') return (abilities ??= printedAbilities(definition(), id));
      return Reflect.get(definition(), key);
    };
    const card = new Proxy({} as CardInstance, {
      get: (_target, key) => read(key),
      ownKeys: () => [
        ...new Set([...Reflect.ownKeys(definition()), ...Reflect.ownKeys(runtime), 'abilities']),
      ],
      getOwnPropertyDescriptor(_target, key) {
        const value = read(key);
        return value === undefined ? undefined : { enumerable: true, configurable: true, value };
      },
      has: (_target, key) => read(key) !== undefined,
      set: (_target, key, value) => {
        checkCardWrite(key);
        if (key !== 'cardsUnder') return Reflect.set(runtime, key, value);
        this.replace(attachment, value);
        return true;
      },
      deleteProperty: (_target, key) => {
        checkCardWrite(key);
        if (key === 'cardsUnder') this.replace(attachment, []);
        return Reflect.deleteProperty(runtime, key);
      },
    });
    this.views.set(id, card);
    return card;
  }

  private fieldView(playerId: '0' | '1'): GameState['playerField'] {
    const source = this.field(playerId);
    const getZone = (key: PropertyKey) =>
      fieldZones.includes(key as FieldZone)
        ? { kind: 'field' as const, playerId, zone: key as FieldZone }
        : undefined;
    const read = (key: PropertyKey) => {
      if (typeof key === 'symbol') return undefined;
      const location = getZone(key);
      return location ? this.bucket(location) : Reflect.get(source, key);
    };
    return new Proxy({} as GameState['playerField'], {
      get: (_target, key) => read(key),
      ownKeys: () => Reflect.ownKeys(source),
      has: (_target, key) => typeof key === 'string' && Reflect.has(source, key),
      getOwnPropertyDescriptor: (_target, key) => viewDescriptor(source, key, read),
      set: (_target, key, value) => {
        const location = getZone(key);
        if (!location) return Reflect.set(source, key, value);
        this.replace(location, value);
        return true;
      },
    });
  }

  private find(id: CardInstanceId): LeanCardMatch | null {
    if (!Object.hasOwn(this.state.cardsById, id)) return null;
    const location = this.locations.has(id) ? this.locations.get(id) : this.entry(id).location;
    if (!location) return null;
    const index = this.idsAt(location).indexOf(id);
    if (index < 0) return null;
    const match = { index, container: this.bucket(location) };
    switch (location.kind) {
      case 'field':
        return { ...match, playerId: this.playerId(location.playerId), zone: location.zone };
      case 'resolution':
        return { ...match, playerId: this.playerId('0'), zone: 'resolution' };
      case 'attached': {
        const parent = this.find(location.parentId);
        return (
          parent && {
            ...match,
            playerId: parent.playerId,
            zone: 'under',
            parentCardId: location.parentId,
          }
        );
      }
      case 'deckWindow':
        return null;
    }
  }

  private playerId(field: '0' | '1'): string {
    return field === '0' ? (this.state.playerId ?? field) : (this.state.playerTwoId ?? field);
  }

  private createGameView(): GameState {
    const first = this.fieldView('0');
    const second = this.fieldView('1');
    const resolution = { kind: 'resolution' } as const;
    const read = (key: PropertyKey) => {
      if (typeof key === 'symbol' || isLeanField(key)) return undefined;
      if (key === 'playerField') return first;
      if (key === 'playerTwoField') return second;
      if (key === 'resolution') return this.bucket(resolution);
      return Reflect.get(this.state, key);
    };
    return new Proxy({} as GameState, {
      get: (_target, key) => read(key),
      ownKeys: () => Reflect.ownKeys(this.state).filter((key) => !isLeanField(key)),
      has: (_target, key) =>
        typeof key === 'string' && !isLeanField(key) && Reflect.has(this.state, key),
      getOwnPropertyDescriptor: (_target, key) =>
        isLeanField(key) ? undefined : viewDescriptor(this.state, key, read),
      set: (_target, key, value) => {
        if (key !== 'resolution') return Reflect.set(this.state, key, value);
        this.replace(resolution, value);
        return true;
      },
      deleteProperty: (_target, key) => Reflect.deleteProperty(this.state, key),
    });
  }
}

function isLeanField(key: PropertyKey) {
  return key === 'leanCardStateVersion' || key === 'cardsById';
}

function checkCardWrite(key: PropertyKey) {
  if (!runtimeFields.has(key) || key === 'gameCardId' || key === 'cardNumber')
    throw new Error('Printed card fields and identity are immutable in lean state');
}

function locationKey(location: CardLocation): string {
  switch (location.kind) {
    case 'field':
      return location.playerId + '/' + location.zone;
    case 'resolution':
      return 'resolution';
    case 'attached':
      return 'under/' + location.parentId;
    case 'deckWindow':
      throw new Error('Deck windows are outside the lean move slice');
  }
}

function countCardIds(ids: Ids) {
  const counts = new Map<CardInstanceId, number>();
  for (const id of ids) {
    if (id != null) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}
function viewDescriptor(source: object, key: PropertyKey, read: (key: PropertyKey) => unknown) {
  if (!Object.hasOwn(source, key)) return undefined;
  return { configurable: true, enumerable: true, value: read(key) };
}
