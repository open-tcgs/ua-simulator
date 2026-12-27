import { current, isDraft } from 'immer';
import type { CardInstance, CardInstanceId } from '../../types/card/publicTypes';
import type { Field, FieldZone } from '../../types/gameState/field';
import type { GameState } from '../../types/gameState/state';

// This marker travels with the hydrated state through Immer. It is absent from
// JSON, so optimistic clients retain the existing card-object reducer.
const registryProjection = Symbol('registryProjection');

export class RegistryProjection {
  private transition?: CardRegistryTransition;
  private readonly ids = new WeakMap<CardInstance[], readonly (CardInstanceId | null)[]>();

  register(cards: CardInstance[], ids: readonly (CardInstanceId | null)[]) {
    this.ids.set(cards, ids);
  }

  run<T>(state: GameState, run: () => T): T {
    const previous = this.transition;
    if (previous?.state === state) return run();
    this.transition = new CardRegistryTransition(state, this);
    try {
      return run();
    } finally {
      this.transition = previous;
    }
  }

  active(state: GameState): CardRegistryTransition | undefined {
    if (this.transition?.state === state) return this.transition;
  }

  getIds(cards: CardInstance[]) {
    return this.ids.get(isDraft(cards) ? current(cards) : cards);
  }
}

type ProjectedGameState = GameState & { [registryProjection]?: RegistryProjection };

export function bindRegistryProjection(
  G: GameState,
  projection: RegistryProjection,
): ProjectedGameState {
  return { ...G, [registryProjection]: projection };
}

export function withoutRegistryProjection(G: ProjectedGameState): GameState {
  if (!G[registryProjection]) return G;
  const legacy = { ...G };
  delete legacy[registryProjection];
  return legacy;
}

type ContainerView = {
  container: CardInstance[];
  playerId: string;
  zone: string;
  parentCardId?: CardInstanceId;
};

export type RegistryMatch = ContainerView & { index: number };

type Root = {
  view: ContainerView;
  ids: Array<CardInstanceId | null>;
  entries: Array<[CardInstanceId, RegistryMatch]>;
  attachments: CardInstance[][];
  hosts: CardInstance[];
  priority: number;
};

export const registryFieldZones: readonly FieldZone[] = [
  'frontLine',
  'energyLine',
  'hand',
  'deck',
  'sidelined',
  'removal',
  'life',
];

function canContainAttachments(zone: string) {
  return (
    zone === 'frontLine' || zone === 'energyLine' || zone === 'sidelined' || zone === 'removal'
  );
}

function fieldViews(field: Field, playerId: string): ContainerView[] {
  return registryFieldZones.map((zone) => ({ container: field[zone], playerId, zone }));
}

function transientViews(G: GameState): ContainerView[] {
  const active = G.activeResolution;
  const playerId = active?.playerId || '0';
  const views: ContainerView[] = [];
  if (G.resolution) views.push({ container: G.resolution, playerId, zone: 'resolution' });
  views.push(...deckWindowViews(active?.deckWindows, playerId));
  if (active?.revealedCards) {
    views.push({ container: active.revealedCards, playerId, zone: 'revealed' });
  }
  return views;
}

function deckWindowViews(
  windows: NonNullable<GameState['activeResolution']>['deckWindows'],
  playerId: string,
): ContainerView[] {
  return Object.values(windows ?? {}).flatMap((window) => {
    const owner = window.deckOwnerId ?? playerId;
    const views: ContainerView[] = [];
    if (window.cards) views.push({ container: window.cards, playerId: owner, zone: 'deckWindow' });
    if (window.selectedCards) {
      views.push({ container: window.selectedCards, playerId: owner, zone: 'selectedDeckWindow' });
    }
    return views;
  });
}

function listIds(container: CardInstance[]) {
  return Array.from(container, (card) => card?.gameCardId ?? null);
}

function compareLocation(first: ContainerView, second: ContainerView) {
  return (
    first.container === second.container &&
    first.playerId === second.playerId &&
    first.zone === second.zone
  );
}

/**
 * Registry ownership is scoped to one synchronous Immer transition. The
 * existing card arrays are live views for rule modules that still use them.
 * CardStorage writes refresh only the buckets whose membership changed.
 */
class CardRegistryTransition {
  private readonly cardsById = new Map<CardInstanceId, Set<RegistryMatch>>();
  private readonly containers = new Map<CardInstance[], Root>();
  private readonly owners = new Map<CardInstance, Root>();
  private fields: Root[] = [];
  private transient: Root[] = [];
  private first?: Field;
  private second?: Field;

  constructor(
    readonly state: GameState,
    private readonly projection: RegistryProjection,
  ) {}

  private register(view: ContainerView, priority: number): Root {
    const root = {
      view,
      priority,
      ids: [...(this.projection.getIds(view.container) ?? listIds(view.container))],
      entries: [],
      attachments: [],
      hosts: [],
    };
    this.containers.set(view.container, root);
    this.index(root);
    return root;
  }

  private add(root: Root, view: ContainerView, id: CardInstanceId, index: number) {
    const entry = { ...view, index };
    const matches = this.cardsById.get(id) ?? new Set();
    matches.add(entry);
    this.cardsById.set(id, matches);
    root.entries.push([id, entry]);
  }

  private index(root: Root) {
    const { view, ids } = root;
    if (view.zone === 'selectedDeckWindow') return;
    ids.forEach((id, index) => {
      if (id !== null) this.add(root, view, id, index);
    });
    if (!canContainAttachments(view.zone)) return;
    view.container.forEach((host) => {
      if (!host) return;
      this.owners.set(host, root);
      root.hosts.push(host);
      const container = host.cardsUnder;
      if (!container) return;
      this.containers.set(container, root);
      root.attachments.push(container);
      container.forEach((card, index) => {
        if (!card) return;
        this.add(
          root,
          { ...view, container, zone: 'under', parentCardId: host.gameCardId },
          card.gameCardId,
          index,
        );
      });
    });
  }

  private clear(root: Root) {
    for (const [id, entry] of root.entries) {
      const matches = this.cardsById.get(id);
      matches?.delete(entry);
      if (matches?.size === 0) this.cardsById.delete(id);
    }
    for (const container of root.attachments) {
      if (this.containers.get(container) === root) this.containers.delete(container);
    }
    for (const host of root.hosts) {
      if (this.owners.get(host) === root) this.owners.delete(host);
    }
    root.entries = [];
    root.attachments = [];
    root.hosts = [];
  }

  private remove(root: Root) {
    this.clear(root);
    this.containers.delete(root.view.container);
  }

  private syncFields() {
    const { playerField, playerTwoField } = this.state;
    if (this.first === playerField && this.second === playerTwoField) return;
    this.fields.forEach((root) => this.remove(root));
    this.first = playerField;
    this.second = playerTwoField;
    const views = [...fieldViews(playerField, '0'), ...fieldViews(playerTwoField, '1')];
    this.fields = views.map((view, index) => this.register(view, index));
  }

  private syncTransient() {
    const views = transientViews(this.state);
    if (
      views.length === this.transient.length &&
      views.every((view, index) => compareLocation(view, this.transient[index].view))
    )
      return;
    this.transient.forEach((root) => this.remove(root));
    this.transient = views.map((view, index) => this.register(view, this.fields.length + index));
  }

  find(id: CardInstanceId): RegistryMatch | null {
    this.syncFields();
    this.syncTransient();
    const matches = this.cardsById.get(id);
    if (!matches) return null;
    let result: RegistryMatch | null = null;
    let priority = Infinity;
    // Entries within one bucket are registered in legacy lookup order, with
    // direct cards before attachments and earlier host slots before later ones.
    for (const match of matches) {
      const root = this.containers.get(match.container);
      if (!root || root.priority >= priority) continue;
      priority = root.priority;
      result = match;
    }
    return result;
  }

  edit<T>(container: CardInstance[], editIds: (ids: Root['ids']) => void, editCards: () => T): T {
    let root = this.containers.get(container);
    if (!root) {
      this.syncFields();
      this.syncTransient();
      root = this.containers.get(container);
    }
    if (!root) return editCards();
    this.clear(root);
    if (root.view.container === container) editIds(root.ids);
    const result = editCards();
    this.index(root);
    return result;
  }

  replace(owner: unknown, previous: unknown, next: unknown) {
    const root = Array.isArray(previous) ? this.containers.get(previous) : undefined;
    if (root && root.view.container === previous && Array.isArray(next)) {
      this.remove(root);
      root.view.container = next;
      root.ids = listIds(next);
      this.containers.set(next, root);
      this.index(root);
      return;
    }
    const parent = this.owners.get(owner as CardInstance) ?? root;
    if (parent) {
      this.clear(parent);
      this.index(parent);
    }
  }
}

let transition: CardRegistryTransition | undefined;

export function withCardRegistryTransition<T>(state: ProjectedGameState, run: () => T): T {
  const projection = state[registryProjection];
  if (!projection && !transition) return run();

  const previous = transition;
  transition = undefined;
  try {
    return projection
      ? projection.run(state, () => {
          transition = projection.active(state);
          return run();
        })
      : run();
  } finally {
    transition = previous;
  }
}

export function findRegistryMatch(
  state: ProjectedGameState,
  id: CardInstanceId,
): RegistryMatch | null | undefined {
  return state[registryProjection]?.active(state)?.find(id);
}

export function editRegistryBucket<T>(
  container: CardInstance[],
  editIds: (ids: (CardInstanceId | null)[]) => void,
  editCards: () => T,
): T {
  return transition ? transition.edit(container, editIds, editCards) : editCards();
}

export function replaceRegistryBucket(owner: unknown, previous: unknown, next: unknown): void {
  transition?.replace(owner, previous, next);
}
