import { CardInstance, CardRestrictions, EffectAction, GameEvent, GameState } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { findCardById } from './findCardById';
import { hasActionField } from './actionLike';

type AbilityChoiceHistoryFilter = NonNullable<CardRestrictions['chosenByAbilityThisTurn']>;

type SourceMatchContext = {
  event: Extract<GameEvent, { type: 'abilityTargetChosen' }>;
  sourceCard: CardInstance;
};

type ChoiceEventRange = { start: number; end: number };

const currentChoiceEvents = new WeakMap<GameState, ChoiceEventRange>();

const TARGET_CHOICE_ACTION_TYPES = new Set<EffectAction['type']>([
  'chooseTarget',
  'forceBlockPair',
  'gainAbility',
  'gainKeyword',
  'modifyBP',
  'moveToZone',
  'placeUnder',
  'playCard',
  'preventAttacking',
  'preventBlocking',
  'sideline',
  'switchState',
]);

function isTargetChoiceAction(action: EffectAction): boolean {
  if (!TARGET_CHOICE_ACTION_TYPES.has(action.type)) return false;
  if (!hasActionField(action, 'target')) return false;
  return (
    action.target === 'choice' ||
    action.target === 'opponentChoice' ||
    action.target === 'opponentDecision'
  );
}

function getSourceAbilityMetadata(G: GameState): {
  sourceAbilityId?: string;
  timing?: Extract<GameEvent, { type: 'abilityTargetChosen' }>['timing'];
} {
  const ability = G.activeResolution?.ability;
  return {
    sourceAbilityId: ability?.id,
    timing: ability?.timing,
  };
}

function recordAbilityTargetChoices(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  sourcePlayerId: string,
): void {
  const targets = action.chosenTargets ?? [];
  if (!isTargetChoiceAction(action)) return;
  const confirmed: string[] = [];

  const { sourceAbilityId, timing } = getSourceAbilityMetadata(G);

  for (const targetCardId of targets) {
    const targetOwner = findCardContainer(G, targetCardId)?.playerId;
    if (!targetOwner) continue;

    confirmed.push(targetCardId);

    G.turnHistory.events.push({
      type: 'abilityTargetChosen',
      playerId: sourcePlayerId,
      targetCardId,
      targetPlayerId: targetOwner,
      sourceCardId,
      sourceAbilityId,
      sourcePlayerId,
      actionType: action.type,
      timing,
    });
  }

  bindConfirmedChoices(G, sourceCardId, confirmed);
}

function bindConfirmedChoices(G: GameState, sourceCardId: string, confirmed: string[]): void {
  const resolution = G.activeResolution;
  if (resolution?.sourceCardId !== sourceCardId) return;
  (resolution.abilityChoiceIds ??= []).push(...confirmed);
  const pending = resolution.pendingChoiceObservers;
  if (!pending) return;
  delete resolution.pendingChoiceObservers;
  if (!confirmed.length) return;
  for (const observer of pending) {
    G.fieldEffects.push({ ...observer, chosenTargetIds: [...confirmed] });
  }
}

export function withRecordedAbilityTargetChoices<T>(
  G: GameState,
  action: EffectAction,
  sourceCardId: string,
  playerId: string,
  run: () => T,
): T {
  // Record the choices before the handler changes the field, preserving event order.
  // Target revalidation can ignore just these events until the handler returns.
  const start = G.turnHistory.events.length;
  recordAbilityTargetChoices(G, action, sourceCardId, playerId);
  const end = G.turnHistory.events.length;
  const previous = currentChoiceEvents.get(G);
  if (start === end && !previous) return run();

  currentChoiceEvents.set(G, { start, end });
  try {
    return run();
  } finally {
    if (previous) currentChoiceEvents.set(G, previous);
    else currentChoiceEvents.delete(G);
  }
}

// Instantiated cards append the source instance ID to the authored ability ID.
export function matchesAuthoredAbility(
  id: string | undefined,
  authoredId: string,
  sourceCardId: string,
): boolean {
  return id === authoredId || id === `${authoredId}-${sourceCardId}`;
}

function eventMatchesChoice(
  event: GameEvent,
  targetCardId: string,
  playerId: string,
  authoredAbilityId?: string,
): event is Extract<GameEvent, { type: 'abilityTargetChosen' }> {
  return (
    event.type === 'abilityTargetChosen' &&
    event.targetCardId === targetCardId &&
    event.sourcePlayerId === playerId &&
    (authoredAbilityId === undefined ||
      matchesAuthoredAbility(event.sourceAbilityId, authoredAbilityId, event.sourceCardId))
  );
}

export function wasChosenByAbilityThisTurn(
  G: GameState,
  targetCardId: string,
  playerId: string,
  filter: AbilityChoiceHistoryFilter | undefined,
  sourceMatches?: (context: SourceMatchContext) => boolean,
  scope: 'all' | 'priorActions' = 'all',
): boolean {
  const current = scope === 'priorActions' ? currentChoiceEvents.get(G) : undefined;
  const authoredAbilityId = filter?.sourceAbilityId;
  return G.turnHistory.events.some((event, index) => {
    if (!eventMatchesChoice(event, targetCardId, playerId, authoredAbilityId)) return false;
    if (current && index >= current.start && index < current.end) return false;

    if (!filter?.sourceRestrictions || !sourceMatches) return true;

    const sourceCard = findCardById(G, event.sourceCardId);
    if (!sourceCard) return false;

    return sourceMatches({ event, sourceCard });
  });
}
