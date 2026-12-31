import { resolveCardDefinition } from '../../src/game/selectors/cardDefinitionResolver';
import { getResolutionOwner } from '../../src/game/effectResolver/queries/getEffectiveCardName';
import type {
  CardsUnder,
  Field,
  GameEvent,
  GameState,
  PublicReveal,
  ResolutionDecisionToken,
} from '@core-types';
import { canViewerSeeCardUnderFace, getPower } from '../../src/game/effectResolver';
import { hiddenDeckWindowIds, redactPrivateDeckWindowState } from '../../src/game/createGame';
import { redactPrivateDepartureState } from '../../src/game/privateDepartureView';
import type { ScenarioPlayerId, ScenarioViewer } from '../scenario/contracts';

export interface ActiveResolutionTraceSummary {
  phase: string | null;
  actionIndex: number | null;
  abilityId: string | null;
  sourceCardId: string | null;
  playerId: string | null;
  targets: string[];
  lastActionResultCount: number | null;
  resolutionDecision: ResolutionDecisionToken | null;
}

export interface ZoneTransitionDiff {
  cardId: string;
  cardNumber: string;
  name: string;
  fromPlayerId: ScenarioPlayerId | null;
  fromZone: string | null;
  fromParentCardId: string | null;
  fromPrivateUnder: boolean;
  toPlayerId: ScenarioPlayerId | null;
  toZone: string | null;
  toParentCardId: string | null;
  toPrivateUnder: boolean;
}

export interface BpChangeDiff {
  cardId: string;
  cardNumber: string;
  name: string;
  playerId: ScenarioPlayerId;
  zone: 'frontLine' | 'energyLine';
  beforeBp: number | null;
  afterBp: number | null;
}

export interface TraceEntry {
  stepIndex: number;
  timestamp: string;
  observed: {
    move: string;
    args: unknown[];
    playerId: ScenarioPlayerId;
    accepted: boolean;
    rejectedReason?: string;
    beforeStateId: number;
    afterStateId: number;
    beforeStage: string;
    afterStage: string;
    newTurnHistoryEvents: GameEvent[];
    publicReveals: PublicReveal[];
    activeResolution: ActiveResolutionTraceSummary | null;
    observability: 'move_and_events_only';
  };
  diffs: {
    zoneTransitions: ZoneTransitionDiff[];
    bpChanges: BpChangeDiff[];
    apDelta: { '0': number; '1': number };
    energyDelta: { '0': number; '1': number };
    lifeCountDelta: { '0': number; '1': number };
    usedAbilitiesAdded: string[];
    usedNamedAbilitiesAdded: string[];
  };
  gapHint?: string;
}

interface CardLocationEntry {
  cardId: string;
  cardNumber: string;
  name: string;
  playerId: ScenarioPlayerId | null;
  zone: string;
  parentCardId: string | null;
  isPrivateUnder: boolean;
  bp: number | null;
}

const TOP_ZONES: Array<
  keyof Pick<Field, 'frontLine' | 'energyLine' | 'hand' | 'deck' | 'life' | 'sidelined' | 'removal'>
> = ['frontLine', 'energyLine', 'hand', 'deck', 'life', 'sidelined', 'removal'];

function indexUnderCards(
  underCards: CardsUnder[] | undefined,
  playerId: ScenarioPlayerId,
  zone: string,
  parentCardId: string,
  out: Map<string, CardLocationEntry>,
): void {
  for (const under of underCards ?? []) {
    out.set(under.gameCardId, {
      cardId: under.gameCardId,
      cardNumber: under.cardNumber,
      name: resolveCardDefinition(under).name,
      playerId,
      zone: `${zone}.cardsUnder`,
      parentCardId,
      isPrivateUnder: (under.visibility ?? 'public') !== 'public',
      bp: null,
    });
    indexUnderCards(under.cardsUnder, playerId, zone, under.gameCardId, out);
  }
}

function indexFieldCards(
  G: GameState,
  field: Field,
  playerId: ScenarioPlayerId,
  out: Map<string, CardLocationEntry>,
): void {
  for (const zone of TOP_ZONES) {
    for (const card of field[zone]) {
      const bp =
        (zone === 'frontLine' || zone === 'energyLine') && resolveCardDefinition(card).type === 'character'
          ? getPower(card, G, playerId)
          : null;
      out.set(card.gameCardId, {
        cardId: card.gameCardId,
        cardNumber: card.cardNumber,
        name: resolveCardDefinition(card).name,
        playerId,
        zone,
        parentCardId: null,
        isPrivateUnder: false,
        bp,
      });
      indexUnderCards(card.cardsUnder, playerId, zone, card.gameCardId, out);
    }
  }
}

function indexResolution(
  G: GameState,
  out: Map<string, CardLocationEntry>,
  other: Map<string, CardLocationEntry>,
) {
  for (const card of G.resolution ?? []) {
    const owner = other.get(card.gameCardId)?.playerId ?? getResolutionOwner(G, card.gameCardId);
    const playerId = owner === '0' || owner === '1' ? owner : null;
    if (!out.has(card.gameCardId)) {
      out.set(card.gameCardId, {
        cardId: card.gameCardId,
        cardNumber: card.cardNumber,
        name: resolveCardDefinition(card).name,
        playerId,
        zone: 'resolution',
        parentCardId: null,
        isPrivateUnder: false,
        bp: null,
      });
    }
  }
}

function diffGameLocations(beforeG: GameState, afterG: GameState) {
  const before = buildLocationIndex(beforeG);
  const after = buildLocationIndex(afterG);
  indexResolution(beforeG, before, after);
  indexResolution(afterG, after, before);
  return diffLocations(before, after);
}

function buildLocationIndex(G: GameState): Map<string, CardLocationEntry> {
  const index = new Map<string, CardLocationEntry>();
  indexFieldCards(G, G.playerField, '0', index);
  indexFieldCards(G, G.playerTwoField, '1', index);
  return index;
}

function summarizeActiveResolution(G: GameState): ActiveResolutionTraceSummary | null {
  const active = G.activeResolution;
  if (!active) return null;
  const targets = active.targets ?? [];
  return {
    phase: active.phase ?? null,
    actionIndex: active.actionIndex ?? null,
    abilityId: active.ability ? active.ability.id : null,
    sourceCardId: active.sourceCardId ?? null,
    playerId: active.playerId ?? null,
    targets: [...targets],
    lastActionResultCount: active.lastActionResultCount ?? null,
    resolutionDecision: active.resolutionDecision ?? null,
  };
}

function emptyLocationMeta() {
  return {
    playerId: null,
    zone: null,
    parentCardId: null,
    isPrivateUnder: false,
  };
}

function buildZoneTransition(
  cardId: string,
  prev: CardLocationEntry | undefined,
  next: CardLocationEntry | undefined,
): ZoneTransitionDiff | null {
  const from = prev ?? emptyLocationMeta();
  const to = next ?? emptyLocationMeta();
  if (
    from.zone === to.zone &&
    from.playerId === to.playerId &&
    from.parentCardId === to.parentCardId
  ) {
    return null;
  }
  const identity = next ?? prev;
  return {
    cardId,
    cardNumber: identity ? identity.cardNumber : 'UNKNOWN',
    name: identity ? identity.name : 'UNKNOWN',
    fromPlayerId: from.playerId,
    fromZone: from.zone,
    fromParentCardId: from.parentCardId,
    fromPrivateUnder: from.isPrivateUnder,
    toPlayerId: to.playerId,
    toZone: to.zone,
    toParentCardId: to.parentCardId,
    toPrivateUnder: to.isPrivateUnder,
  };
}

function buildBpChange(
  cardId: string,
  prev: CardLocationEntry | undefined,
  next: CardLocationEntry | undefined,
): BpChangeDiff | null {
  if (!next?.playerId || (next.zone !== 'frontLine' && next.zone !== 'energyLine')) return null;
  if (prev?.bp === next.bp) return null;
  return {
    cardId,
    cardNumber: next.cardNumber,
    name: next.name,
    playerId: next.playerId,
    zone: next.zone,
    beforeBp: prev?.bp ?? null,
    afterBp: next.bp,
  };
}

function diffLocations(
  beforeMap: Map<string, CardLocationEntry>,
  afterMap: Map<string, CardLocationEntry>,
): { zoneTransitions: ZoneTransitionDiff[]; bpChanges: BpChangeDiff[] } {
  const allIds = new Set([...beforeMap.keys(), ...afterMap.keys()]);
  const zoneTransitions: ZoneTransitionDiff[] = [];
  const bpChanges: BpChangeDiff[] = [];

  for (const cardId of allIds) {
    const prev = beforeMap.get(cardId);
    const next = afterMap.get(cardId);
    const transition = buildZoneTransition(cardId, prev, next);
    if (transition) zoneTransitions.push(transition);
    const bpChange = buildBpChange(cardId, prev, next);
    if (bpChange) bpChanges.push(bpChange);
  }

  return { zoneTransitions, bpChanges };
}

export interface TracePrivacyContext {
  beforeG?: GameState;
  afterG?: GameState;
  decisionOwnerId?: string;
}

function isZoneHiddenToViewer(
  zone: string | null,
  ownerId: ScenarioPlayerId | null,
  isPrivateUnder: boolean,
  viewer: ScenarioPlayerId,
): boolean {
  if (!zone || !ownerId) return false;
  if (zone === 'deck' || zone === 'life') return true;
  if (zone === 'hand') return ownerId !== viewer;
  if (zone.endsWith('.cardsUnder')) {
    return isPrivateUnder && !canViewerSeeCardUnderFace({ visibility: 'hidden' }, ownerId, viewer);
  }
  return false;
}

function addRevealEventIds(event: GameEvent, revealed: Set<string>): void {
  if (event.type !== 'reveal') return;
  revealed.add(event.cardId);
  const windowCards = (event.deckWindow as { cards?: Array<{ gameCardId?: string }> } | undefined)
    ?.cards;
  for (const card of windowCards ?? []) {
    if (card.gameCardId) revealed.add(card.gameCardId);
  }
}

function addStepPublicReveals(
  context: TracePrivacyContext | undefined,
  revealed: Set<string>,
): void {
  if (!context?.afterG) return;
  const beforeLen = context.beforeG?.publicReveals?.length ?? 0;
  const afterReveals = context.afterG.publicReveals ?? [];
  const sliceStart = afterReveals.length >= beforeLen ? beforeLen : 0;
  for (const reveal of afterReveals.slice(sliceStart)) {
    revealed.add(reveal.cardId);
  }
}

function collectRevealedIdsForStep(entry: TraceEntry, context?: TracePrivacyContext): Set<string> {
  const revealed = new Set<string>();
  for (const event of entry.observed.newTurnHistoryEvents) {
    addRevealEventIds(event, revealed);
  }
  addStepPublicReveals(context, revealed);
  return revealed;
}

function collectVisibleUnderIds(
  underCards: CardsUnder[] | undefined,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
): void {
  for (const under of underCards ?? []) {
    if (canViewerSeeCardUnderFace(under, ownerId, viewer)) {
      publicIds.add(under.gameCardId);
    }
    collectVisibleUnderIds(under.cardsUnder, ownerId, viewer, publicIds);
  }
}

function collectPublicCardIdsFromState(
  G: GameState | undefined,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
): void {
  if (!G) return;
  for (const pid of ['0', '1'] as const) {
    const field = pid === '0' ? G.playerField : G.playerTwoField;
    const visibleZones: Array<
      keyof Pick<Field, 'frontLine' | 'energyLine' | 'sidelined' | 'removal'>
    > = ['frontLine', 'energyLine', 'sidelined', 'removal'];
    for (const zone of visibleZones) {
      for (const card of field[zone]) {
        publicIds.add(card.gameCardId);
        collectVisibleUnderIds(card.cardsUnder, pid, viewer, publicIds);
      }
    }
    if (pid === viewer) {
      for (const card of field.hand) publicIds.add(card.gameCardId);
    }
  }
  for (const card of G.resolution ?? []) publicIds.add(card.gameCardId);
}

function addIdIfHidden(
  id: string | undefined,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
): void {
  if (id && !publicIds.has(id)) hiddenIds.add(id);
}

function collectHiddenUnderIdsFromList(
  underCards: CardsUnder[] | undefined,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
): void {
  for (const under of underCards ?? []) {
    if (!canViewerSeeCardUnderFace(under, ownerId, viewer)) {
      addIdIfHidden(under.gameCardId, publicIds, hiddenIds);
    }
    collectHiddenUnderIdsFromList(under.cardsUnder, ownerId, viewer, publicIds, hiddenIds);
  }
}

function collectHiddenFieldIdsForSeat(
  field: Field,
  ownerId: ScenarioPlayerId,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
): void {
  for (const card of [...field.deck, ...field.life]) {
    addIdIfHidden(card.gameCardId, publicIds, hiddenIds);
    collectHiddenUnderIdsFromList(card.cardsUnder, ownerId, viewer, publicIds, hiddenIds);
  }
  if (ownerId !== viewer) {
    for (const card of field.hand) addIdIfHidden(card.gameCardId, publicIds, hiddenIds);
  }
  const visibleCards = [
    ...field.frontLine,
    ...field.energyLine,
    ...field.sidelined,
    ...field.removal,
  ];
  for (const card of visibleCards) {
    collectHiddenUnderIdsFromList(card.cardsUnder, ownerId, viewer, publicIds, hiddenIds);
  }
}

function collectHiddenFieldIdsFromState(
  G: GameState | undefined,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
): void {
  if (!G) return;
  collectHiddenFieldIdsForSeat(G.playerField, '0', viewer, publicIds, hiddenIds);
  collectHiddenFieldIdsForSeat(G.playerTwoField, '1', viewer, publicIds, hiddenIds);
}

function collectSinglePrivateDeckWindow(
  lookId: string,
  win: NonNullable<GameState['activeResolution']>['deckWindows'] extends
    | Record<string, infer W>
    | undefined
    ? W
    : never,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
): void {
  hiddenWindowIds.add(lookId);
  if (win.lookId) hiddenWindowIds.add(win.lookId);
  for (const id of [...(win.selectedCardIds ?? []), ...(win.remainingCardIds ?? [])]) {
    addIdIfHidden(id, publicIds, hiddenIds);
  }
  for (const card of [...(win.cards ?? []), ...(win.selectedCards ?? [])]) {
    addIdIfHidden(card.gameCardId, publicIds, hiddenIds);
  }
}

function collectPrivateTargets(
  active: NonNullable<GameState['activeResolution']>,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
): void {
  const targets = [
    ...(active.targets ?? []),
    ...(active.selectedTargets ?? []),
    ...(active.validTargets ?? []),
  ];
  for (const id of targets) addIdIfHidden(id, publicIds, hiddenIds);
}

function collectPrivateWindowIdsFromState(
  G: GameState | undefined,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
): void {
  const active = G?.activeResolution;
  if (!active) return;
  const hidden = hiddenDeckWindowIds(active, viewer);
  for (const lookId of hidden) {
    collectSinglePrivateDeckWindow(
      lookId,
      active.deckWindows![lookId],
      publicIds,
      hiddenIds,
      hiddenWindowIds,
    );
  }
  if (hidden.length || (active.pendingBpReferenceDecision && active.playerId !== viewer)) {
    collectPrivateTargets(active, publicIds, hiddenIds);
  }
}

function collectHiddenIdsFromTransitionFallback(
  entry: TraceEntry,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
): void {
  for (const transition of entry.diffs.zoneTransitions) {
    const fromHidden = isZoneHiddenToViewer(
      transition.fromZone,
      transition.fromPlayerId,
      transition.fromPrivateUnder,
      viewer,
    );
    const toHidden = isZoneHiddenToViewer(
      transition.toZone,
      transition.toPlayerId,
      transition.toPrivateUnder,
      viewer,
    );
    if (fromHidden && toHidden) hiddenIds.add(transition.cardId);
  }
}

function collectStatePrivacyIds(
  states: Array<GameState | undefined>,
  viewer: ScenarioPlayerId,
  publicIds: Set<string>,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
): void {
  for (const state of states) collectPublicCardIdsFromState(state, viewer, publicIds);
  for (const state of states) {
    collectHiddenFieldIdsFromState(state, viewer, publicIds, hiddenIds);
    collectPrivateWindowIdsFromState(state, viewer, publicIds, hiddenIds, hiddenWindowIds);
  }
}

function buildHiddenIdSets(
  entry: TraceEntry,
  viewer: ScenarioPlayerId,
  context?: TracePrivacyContext,
): { hiddenIds: Set<string>; hiddenWindowIds: Set<string> } {
  const publicIds = collectRevealedIdsForStep(entry, context);
  const hiddenIds = new Set<string>();
  const hiddenWindowIds = new Set<string>();
  const states = [context?.beforeG, context?.afterG].filter(Boolean) as GameState[];

  if (states.length === 0) {
    collectHiddenIdsFromTransitionFallback(entry, viewer, hiddenIds);
    return { hiddenIds, hiddenWindowIds };
  }
  collectStatePrivacyIds(states, viewer, publicIds, hiddenIds, hiddenWindowIds);
  return { hiddenIds, hiddenWindowIds };
}

function containsHiddenId(value: string, ids: Set<string>): boolean {
  if (ids.has(value)) return true;
  for (const id of ids) {
    if (id.length > 0 && value.endsWith(`-${id}`)) return true;
  }
  return false;
}

function redactTraceIdentifier(
  value: string,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
) {
  return hiddenIds.has(value) || hiddenWindowIds.has(value) ? '[REDACTED]' : value;
}

function redactUnknownValue(
  value: unknown,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
  hideDecisionTokens = false,
): unknown {
  if (typeof value === 'string') {
    return redactTraceIdentifier(value, hiddenIds, hiddenWindowIds);
  }
  if (Array.isArray(value)) {
    return value.map((item) =>
      redactUnknownValue(item, hiddenIds, hiddenWindowIds, hideDecisionTokens),
    );
  }
  if (value && typeof value === 'object') {
    if (hideDecisionTokens && 'decisionId' in value && 'revision' in value) return '[REDACTED]';
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const nextKey = redactTraceIdentifier(k, hiddenIds, hiddenWindowIds);
      out[nextKey] = redactUnknownValue(v, hiddenIds, hiddenWindowIds, hideDecisionTokens);
    }
    return out;
  }
  return value;
}

function isHiddenEventZone(
  zone: string | undefined,
  ownerId: string,
  viewer: ScenarioPlayerId,
): boolean {
  if (!zone) return false;
  if (zone === 'deck' || zone === 'life' || zone === 'lookedCards') return true;
  if (zone === 'hand') return ownerId !== viewer;
  return zone === 'under' || zone.endsWith('.cardsUnder');
}

function redactEventAbilityAndSnapshot(
  cloned: GameEvent & {
    cardSnapshot?: unknown;
    abilityId?: string;
    sourceAbilityId?: string;
  },
  hiddenIds: Set<string>,
): GameEvent {
  if (cloned.abilityId && containsHiddenId(cloned.abilityId, hiddenIds)) {
    cloned.abilityId = '[REDACTED]';
  }
  if (cloned.sourceAbilityId && containsHiddenId(cloned.sourceAbilityId, hiddenIds)) {
    cloned.sourceAbilityId = '[REDACTED]';
  }
  if ('cardId' in cloned && cloned.cardId === '[REDACTED]' && cloned.cardSnapshot) {
    cloned.cardSnapshot = undefined;
  }
  return cloned;
}

function redactSingleGameEvent(
  event: GameEvent,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
): GameEvent {
  const cloned = redactUnknownValue(event, hiddenIds, hiddenWindowIds) as GameEvent & {
    cardSnapshot?: unknown;
    abilityId?: string;
    sourceAbilityId?: string;
  };
  if (cloned.type === 'cardsDrawn' && cloned.playerId !== viewer) delete cloned.drawnCards;
  if (
    event.type === 'movedToZone' &&
    isHiddenEventZone(event.from, event.playerId, viewer) &&
    isHiddenEventZone(event.to, event.playerId, viewer)
  ) {
    (cloned as { cardId: string }).cardId = '[REDACTED]';
  }
  return redactEventAbilityAndSnapshot(cloned, hiddenIds);
}

function redactGameEvents(
  events: GameEvent[],
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
): GameEvent[] {
  return events.map((event) => redactSingleGameEvent(event, viewer, hiddenIds, hiddenWindowIds));
}

function redactActiveResolutionForViewer(
  entry: TraceEntry,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
  context?: TracePrivacyContext,
): ActiveResolutionTraceSummary | null {
  const afterG = context?.afterG;
  const baseSummary = afterG
    ? summarizeActiveResolution(
        redactPrivateDepartureState(redactPrivateDeckWindowState(afterG, viewer), viewer),
      )
    : entry.observed.activeResolution;
  if (!baseSummary) return null;
  const decisionOwnerId = context?.decisionOwnerId ?? baseSummary.playerId;
  const sanitized = redactUnknownValue(
    {
      ...baseSummary,
      resolutionDecision: viewer === decisionOwnerId ? baseSummary.resolutionDecision : null,
    },
    hiddenIds,
    hiddenWindowIds,
  ) as ActiveResolutionTraceSummary;
  if (sanitized.abilityId && containsHiddenId(sanitized.abilityId, hiddenIds)) {
    sanitized.abilityId = '[REDACTED]';
  }
  return sanitized;
}

function isHiddenTransitionIdentity(
  transition: ZoneTransitionDiff,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
): boolean {
  if (hiddenIds.has(transition.cardId)) return true;
  const fromHidden = isZoneHiddenToViewer(
    transition.fromZone,
    transition.fromPlayerId,
    transition.fromPrivateUnder,
    viewer,
  );
  const toHidden = isZoneHiddenToViewer(
    transition.toZone,
    transition.toPlayerId,
    transition.toPrivateUnder,
    viewer,
  );
  return fromHidden && toHidden;
}

function redactSingleZoneTransition(
  transition: ZoneTransitionDiff,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
): ZoneTransitionDiff {
  const redactIdentity = isHiddenTransitionIdentity(transition, viewer, hiddenIds);
  const redactFromParent =
    transition.fromParentCardId !== null && hiddenIds.has(transition.fromParentCardId);
  const redactToParent =
    transition.toParentCardId !== null && hiddenIds.has(transition.toParentCardId);
  if (!redactIdentity && !redactFromParent && !redactToParent) return transition;
  return {
    ...transition,
    ...(redactIdentity
      ? { cardId: '[REDACTED]', cardNumber: '[REDACTED]', name: '[REDACTED]' }
      : {}),
    ...(redactFromParent ? { fromParentCardId: '[REDACTED]' } : {}),
    ...(redactToParent ? { toParentCardId: '[REDACTED]' } : {}),
  };
}

function redactZoneTransitionsForViewer(
  transitions: ZoneTransitionDiff[],
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
): ZoneTransitionDiff[] {
  return transitions.map((transition) => redactSingleZoneTransition(transition, viewer, hiddenIds));
}

function redactUsedAbilityIds(ids: string[], hiddenIds: Set<string>): string[] {
  return ids.map((id) => (containsHiddenId(id, hiddenIds) ? '[REDACTED]' : id));
}

function redactMoveArgsForViewer(
  entry: TraceEntry,
  viewer: ScenarioPlayerId,
  hiddenIds: Set<string>,
  hiddenWindowIds: Set<string>,
  context?: TracePrivacyContext,
): unknown[] {
  const { observed } = entry;
  const decisionOwnerId = context?.decisionOwnerId ?? observed.activeResolution?.playerId;
  const hideDecisionTokens =
    viewer !== observed.playerId ||
    (!observed.accepted && decisionOwnerId != null && viewer !== decisionOwnerId);
  return redactUnknownValue(
    observed.args,
    hiddenIds,
    hiddenWindowIds,
    hideDecisionTokens,
  ) as unknown[];
}

export function projectTraceEntryForViewer(
  entry: TraceEntry,
  viewer: ScenarioViewer,
  context?: TracePrivacyContext,
): TraceEntry {
  if (viewer === 'developer') return entry;
  const { hiddenIds, hiddenWindowIds } = buildHiddenIdSets(entry, viewer, context);
  const args = redactMoveArgsForViewer(entry, viewer, hiddenIds, hiddenWindowIds, context);
  const newTurnHistoryEvents = redactGameEvents(
    entry.observed.newTurnHistoryEvents,
    viewer,
    hiddenIds,
    hiddenWindowIds,
  );
  const publicReveals = redactUnknownValue(
    entry.observed.publicReveals,
    hiddenIds,
    hiddenWindowIds,
  ) as PublicReveal[];
  const activeResolution = redactActiveResolutionForViewer(
    entry,
    viewer,
    hiddenIds,
    hiddenWindowIds,
    context,
  );
  const zoneTransitions = redactZoneTransitionsForViewer(
    entry.diffs.zoneTransitions,
    viewer,
    hiddenIds,
  );

  return {
    ...entry,
    observed: { ...entry.observed, args, newTurnHistoryEvents, publicReveals, activeResolution },
    diffs: {
      ...entry.diffs,
      zoneTransitions,
      usedAbilitiesAdded: redactUsedAbilityIds(entry.diffs.usedAbilitiesAdded, hiddenIds),
      usedNamedAbilitiesAdded: redactUsedAbilityIds(entry.diffs.usedNamedAbilitiesAdded, hiddenIds),
    },
  };
}

export interface BuildTraceEntryInput {
  stepIndex: number;
  move: string;
  args: unknown[];
  playerId: ScenarioPlayerId;
  accepted: boolean;
  rejectedReason?: string;
  beforeG: GameState;
  afterG: GameState;
  beforeStateId: number;
  afterStateId: number;
}

function isAppendOnlyEventSequence(
  beforeEvents: readonly GameEvent[],
  afterEvents: readonly GameEvent[],
): boolean {
  if (beforeEvents.length > afterEvents.length) return false;
  return beforeEvents.every(
    (event, index) => JSON.stringify(event) === JSON.stringify(afterEvents[index]),
  );
}

function didTurnHistoryReset(beforeG: GameState, afterG: GameState): boolean {
  if (beforeG.turn !== afterG.turn || beforeG.turnPlayerId !== afterG.turnPlayerId) {
    return true;
  }
  return !isAppendOnlyEventSequence(beforeG.turnHistory.events, afterG.turnHistory.events);
}

function buildTraceDiffs(
  beforeG: GameState,
  afterG: GameState,
  accepted: boolean,
  turnReset: boolean,
): TraceEntry['diffs'] {
  const { zoneTransitions, bpChanges } = accepted
    ? diffGameLocations(beforeG, afterG)
    : { zoneTransitions: [], bpChanges: [] };
  const prevUsed = turnReset ? new Set<string>() : new Set(beforeG.turnHistory.usedAbilities);
  const prevNamed = turnReset ? new Set<string>() : new Set(beforeG.turnHistory.usedNamedAbilities);

  return {
    zoneTransitions,
    bpChanges,
    apDelta: {
      '0': afterG.playerField.apAvailable - beforeG.playerField.apAvailable,
      '1': afterG.playerTwoField.apAvailable - beforeG.playerTwoField.apAvailable,
    },
    energyDelta: {
      '0': afterG.playerField.energyAvailable - beforeG.playerField.energyAvailable,
      '1': afterG.playerTwoField.energyAvailable - beforeG.playerTwoField.energyAvailable,
    },
    lifeCountDelta: {
      '0': afterG.playerField.life.length - beforeG.playerField.life.length,
      '1': afterG.playerTwoField.life.length - beforeG.playerTwoField.life.length,
    },
    usedAbilitiesAdded: afterG.turnHistory.usedAbilities.filter((id) => !prevUsed.has(id)),
    usedNamedAbilitiesAdded: afterG.turnHistory.usedNamedAbilities.filter(
      (id) => !prevNamed.has(id),
    ),
  };
}

export function buildTraceEntry(params: BuildTraceEntryInput): TraceEntry {
  const {
    stepIndex,
    move,
    args,
    playerId,
    accepted,
    rejectedReason,
    beforeG,
    afterG,
    beforeStateId,
    afterStateId,
  } = params;
  const turnReset = accepted && didTurnHistoryReset(beforeG, afterG);
  const newTurnHistoryEvents = accepted
    ? structuredClone(
        turnReset
          ? afterG.turnHistory.events
          : afterG.turnHistory.events.slice(beforeG.turnHistory.events.length),
      )
    : [];

  return {
    stepIndex,
    timestamp: new Date().toISOString(),
    observed: {
      move,
      args: structuredClone(args),
      playerId,
      accepted,
      ...(rejectedReason ? { rejectedReason } : {}),
      beforeStateId,
      afterStateId,
      beforeStage: beforeG.stage ?? 'main',
      afterStage: afterG.stage ?? 'main',
      newTurnHistoryEvents,
      publicReveals: accepted ? structuredClone(afterG.publicReveals ?? []) : [],
      activeResolution: summarizeActiveResolution(afterG),
      observability: 'move_and_events_only',
    },
    diffs: buildTraceDiffs(beforeG, afterG, accepted, turnReset),
    ...(!accepted
      ? {
          gapHint:
            'Move was rejected or did not advance state. Call get_decision to inspect legal moves/tokens, or flag a gap if printed card text implies this action should be legal.',
        }
      : {}),
  };
}
