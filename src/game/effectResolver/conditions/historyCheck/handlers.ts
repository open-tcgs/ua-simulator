import { AbilityCost, CardInstance, GameEvent, GameState } from '@core-types';
import { ConditionBranch, ConditionHandler } from '../types';
import { matchesName, matchesAffinity } from '@engine/utils';
import { findCardContainer } from '../../queries/findCardContainer';
import { findCardById } from '../../queries/findCardById';
import { getLastKnownCardOwner } from '../../queries/getLastKnownCardOwner';
import { matchesRestrictions } from '../../queries/matchesRestrictions';
import { checkCardMatch } from '../../queries/checkCardMatch';
import { hasEffectiveCardType } from '../../queries/effectiveCardType';
import { wasChosenByAbilityThisTurn } from '../../queries/abilityTargetChoiceHistory';
import { compare } from '../../compare';
// eslint-disable-next-line no-restricted-imports -- Import the owning Zod contract without duplicating or re-exporting it.
import { sidelinedHistoryRestrictionsAreSupported } from '../../../../types/rules/conditions/history/historyCheck';
import { getEffectiveCardName } from '../../queries/getEffectiveCardName';
import { getPlayedCardEvents, isHandUse } from '../../mutators/playedCardHistory';

export const sidelinedThisTurnHandler: ConditionHandler = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  if (condition.type !== 'historyCheck') return false;
  // Preserve legacy unfiltered history for saved games that lack event snapshots.
  if (
    !condition.restrictions &&
    !condition.targetField &&
    !condition.from &&
    condition.count === undefined
  ) {
    return G.turnHistory.sidelinedThisTurn;
  }
  if (condition.restrictions && !sidelinedHistoryRestrictionsAreSupported(condition.restrictions))
    return false;
  const count = G.turnHistory.events.filter(
    (event) =>
      event.type === 'sidelined' &&
      historyOwnerMatches(event.playerId, condition.targetField, playerId) &&
      (!condition.from || event.from === condition.from) &&
      (!condition.restrictions ||
        sidelinedEventMatchesRestrictions(event, condition.restrictions, playerId)),
  ).length;
  return condition.count === undefined
    ? count > 0
    : compare(count, condition.operator ?? '>=', condition.count);
};

function historyOwnerMatches(
  owner: string,
  target: 'self' | 'opponent' | 'any' | undefined,
  playerId: string,
): boolean {
  if (target === 'self') return owner === playerId;
  if (target === 'opponent') return owner !== playerId;
  return true;
}

function sidelinedEventMatchesRestrictions(
  event: Extract<GameEvent, { type: 'sidelined' }>,
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  playerId: string,
): boolean {
  if (!historyOwnerMatches(event.playerId, restrictions.targetField, playerId)) return false;
  if (
    restrictions.zones &&
    (!event.from || !restrictions.zones.some((zone) => zone === event.from))
  )
    return false;
  if (!sidelinedSnapshotMatches(event.cardSnapshot, restrictions)) return false;
  return (
    !restrictions.anyOf ||
    restrictions.anyOf.some((branch) => sidelinedEventMatchesRestrictions(event, branch, playerId))
  );
}

function sidelinedSnapshotMatches(
  snapshot: Extract<GameEvent, { type: 'sidelined' }>['cardSnapshot'],
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
): boolean {
  if (restrictions.type && snapshot?.type !== restrictions.type) return false;
  if (
    restrictions.name &&
    (!snapshot ||
      !matchesName(snapshot, restrictions.name, { effectiveName: snapshot.effectiveName }))
  )
    return false;
  if (
    restrictions.excludeName &&
    (!snapshot ||
      matchesName(snapshot, restrictions.excludeName, { effectiveName: snapshot.effectiveName }))
  )
    return false;
  return true;
}

export const noSidelinedThisTurnHandler: ConditionHandler = (
  G,
  condition,
  sourceCardId,
  playerId,
) =>
  condition.type === 'historyCheck' &&
  (!condition.restrictions || sidelinedHistoryRestrictionsAreSupported(condition.restrictions)) &&
  !sidelinedThisTurnHandler(G, condition, sourceCardId, playerId);

export const opponentSidelinedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter(
    (e): e is Extract<GameEvent, { type: 'sidelined' }> => {
      if (e.type !== 'sidelined' || e.playerId === playerId) return false;
      // Sideline entry also records placements from life resolution and other non-field zones.
      // Keep accepting legacy history events that did not record a departure zone.
      if (e.from !== undefined && e.from !== 'frontLine' && e.from !== 'energyLine') return false;

      const sidelinedCard = findCardById(G, e.cardId);
      if (!sidelinedCard) return !condition.restrictions;

      return matchesRestrictions(sidelinedCard, condition.restrictions, {
        G,
        sourceCardId,
        playerId,
      });
    },
  );

  if (condition.count !== undefined) {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

export const noOpponentSidelinedThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, sourceCardId, playerId) => {
  return !opponentSidelinedThisTurnHandler(G, condition, sourceCardId, playerId);
};

export const sidelinedByThisCardThisTurnHandler: ConditionHandler = (
  G,
  condition,
  sourceCardId,
) => {
  return G.turnHistory.events.some(
    (e): e is Extract<GameEvent, { type: 'sidelined' }> =>
      e.type === 'sidelined' && String(e.sourceCardId) === String(sourceCardId),
  );
};

export const sidelinedByOpponentAbilityHandler: ConditionHandler = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const events = G.turnHistory.events.filter(
    (e): e is Extract<GameEvent, { type: 'sidelined' }> =>
      e.type === 'sidelined' && String(e.cardId) === String(sourceCardId),
  );
  if (events.length === 0) return false;
  const lastEvent = events[events.length - 1];
  if (!lastEvent.sourceCardId) return false;

  const sourceInfo = findCardContainer(G, lastEvent.sourceCardId);
  if (!sourceInfo) return false;

  return sourceInfo.playerId !== playerId;
};

export const sidelinedByCardNameHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  _playerId,
) => {
  const events = G.turnHistory.events.filter(
    (e): e is Extract<GameEvent, { type: 'sidelined' }> =>
      e.type === 'sidelined' && String(e.cardId) === String(sourceCardId),
  );
  if (events.length === 0) return false;
  const lastEvent = events[events.length - 1];
  if (!lastEvent.sourceCardId) return false;

  const sourceCard = findCardById(G, lastEvent.sourceCardId);
  if (!sourceCard) return false;

  const match = matchesName(sourceCard, condition.targetCardName || '', {
    // The identity query owns strict zone/provenance inference. Do not pass
    // the condition actor as a fallback for revealed or transient cards.
    effectiveName: getEffectiveCardName(G, sourceCard),
  });
  return condition.operator === '!=' ? !match : match;
};

function getHistoryPlayCandidates(
  G: GameState,
  countMode: ConditionBranch<'historyCheck'>['countMode'],
  sourceCardId: string,
  playerId: string,
  occurrence: number | undefined,
) {
  const plays = getPlayedCardEvents(G);
  if (countMode !== 'handUsesBeforeSourcePlay') return plays;
  if (occurrence === undefined) return undefined;
  const anchor = plays[occurrence];
  if (anchor?.cardId !== sourceCardId || anchor.playerId !== playerId) return undefined;
  return plays.slice(0, occurrence);
}

export const playedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const { countMode } = condition;
  const candidates = getHistoryPlayCandidates(
    G,
    countMode,
    sourceCardId,
    playerId,
    context?.playedCardOccurrence,
  );
  if (!candidates) return false;
  const handUsesOnly = countMode === 'handUses' || countMode === 'handUsesBeforeSourcePlay';
  const restrictions =
    condition.restrictions?.cardId === 'source'
      ? { ...condition.restrictions, cardId: sourceCardId }
      : condition.restrictions;
  const matchingEvents = candidates.filter((e) => {
    if (e.playerId !== playerId || (handUsesOnly && !isHandUse(e))) return false;
    if (!matchesPlayedCardOrigin(e, condition)) return false;
    if (condition.apCostPaid !== undefined) {
      const eventCostPaid = e.apCostPaid ?? 1;
      if (eventCostPaid !== condition.apCostPaid) return false;
    }

    if (handUsesOnly && !restrictions) return true;
    return playedCardMatchesHistoryRestrictions(G, e, restrictions, sourceCardId, playerId);
  });

  if (condition.count !== undefined) {
    const matchingCount =
      condition.restrictions?.uniqueProperty === 'name'
        ? distinctPlayedCardNameCount(G, matchingEvents)
        : matchingEvents.length;
    return compare(matchingCount, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

function matchesPlayedCardOrigin(
  event: Extract<GameEvent, { type: 'playedCard' }>,
  condition: ConditionBranch<'historyCheck'>,
): boolean {
  return (
    (!condition.from || event.originalSourceZone === condition.from) &&
    (!condition.cause || event.provenance?.category === condition.cause)
  );
}

function playedCardMatchesHistoryRestrictions(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'playedCard' }>,
  restrictions: ConditionBranch<'historyCheck'>['restrictions'],
  sourceCardId: string,
  playerId: string,
): boolean {
  const playedCard = findCardById(G, event.cardId);
  const snapshot = event.cardSnapshot;
  if (!playedCard && !snapshot) return false;
  if (!restrictions) return Boolean(playedCard || snapshot);

  // A snapshot is authoritative for unique historical counts. This keeps a
  // card's play-time affinity/name stable after it leaves play or is changed.
  if (restrictions.uniqueProperty === 'name' && snapshot) {
    return snapshotPlayedCardMatches(G, event, snapshot, restrictions, sourceCardId, playerId);
  }

  if (!playedCard) return false;
  return livePlayedCardMatches(G, event, playedCard, restrictions, sourceCardId, playerId);
}

function collectRestrictionTypes(
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  out = new Set<CardInstance['type']>(),
): Set<CardInstance['type']> {
  if (restrictions.type) out.add(restrictions.type);
  for (const branch of restrictions.anyOf ?? []) {
    collectRestrictionTypes(branch, out);
  }
  return out;
}

function withScopedPlayedTypes(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'playedCard' }>,
  playedCard: CardInstance | null | undefined,
  baseTypes: CardInstance['type'][],
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  sourceCardId: string,
  playerId: string,
): CardInstance['type'][] {
  if (!playedCard) return baseTypes;
  const types = [...baseTypes];
  for (const requiredType of collectRestrictionTypes(restrictions)) {
    if (
      !types.includes(requiredType) &&
      hasEffectiveCardType(G, playedCard, requiredType, {
        zone: event.zone,
        evaluatingSourceCardId: sourceCardId,
        scopedOnly: true,
        matchesPrintedRestrictions: (targetCard, targetRestrictions, providerSourceCardId, ownerId) =>
          checkCardMatch(targetCard, targetRestrictions, {
            G,
            playerId: ownerId ?? playerId,
            sourceCardId: providerSourceCardId,
            skipEffectiveType: true,
          }),
      })
    ) {
      types.push(requiredType);
    }
  }
  return types;
}

function snapshotPlayedCardMatches(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'playedCard' }>,
  snapshot: NonNullable<Extract<GameEvent, { type: 'playedCard' }>['cardSnapshot']>,
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!snapshot.name) return false;
  const playedTypes = withScopedPlayedTypes(
    G,
    event,
    findCardById(G, event.cardId),
    [snapshot.type, ...(event.playedAsTypes ?? [])],
    restrictions,
    sourceCardId,
    playerId,
  );
  return matchesPlayedSnapshotRestrictionsWithTypes(
    snapshot,
    playedTypes,
    restrictions,
    G,
    sourceCardId,
    playerId,
  );
}

function matchesPlayedSnapshotRestrictionsWithTypes(
  snapshot: NonNullable<Extract<GameEvent, { type: 'playedCard' }>['cardSnapshot']>,
  playedTypes: CardInstance['type'][],
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  _G: Parameters<ConditionHandler>[0],
  _sourceCardId: string,
  _playerId: string,
): boolean {
  const supported = new Set([
    'name',
    'excludeName',
    'type',
    'affinity',
    'notAffinity',
    'anyOf',
    'uniqueProperty',
  ]);
  if (Object.keys(restrictions).some((key) => !supported.has(key))) return false;
  if (restrictions.type && !playedTypes.includes(restrictions.type)) return false;
  if (!matchesSnapshotNames(snapshot, restrictions)) return false;
  if (!matchesSnapshotAttributes(snapshot, { ...restrictions, type: undefined })) return false;
  if (
    restrictions.anyOf &&
    !restrictions.anyOf.some((branch) =>
      matchesPlayedSnapshotRestrictionsWithTypes(
        snapshot,
        playedTypes,
        branch,
        _G,
        _sourceCardId,
        _playerId,
      ),
    )
  )
    return false;
  return true;
}

function matchesLivePlayedRestrictionsWithTypes(
  playedCard: CardInstance,
  playedTypes: CardInstance['type'][],
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  matchContext: Parameters<typeof matchesRestrictions>[2],
): boolean {
  const { anyOf, type, ...rest } = restrictions;
  if (type && !playedTypes.includes(type)) return false;
  if (Object.keys(rest).length > 0 && !matchesRestrictions(playedCard, rest, matchContext)) {
    return false;
  }
  if (!anyOf || anyOf.length === 0) return true;
  return anyOf.some((branch) =>
    matchesLivePlayedRestrictionsWithTypes(playedCard, playedTypes, branch, matchContext),
  );
}

function livePlayedCardMatches(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'playedCard' }>,
  playedCard: CardInstance,
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  sourceCardId: string,
  playerId: string,
): boolean {
  const playedTypes = withScopedPlayedTypes(
    G,
    event,
    playedCard,
    [playedCard.type, ...(event.playedAsTypes ?? [])],
    restrictions,
    sourceCardId,
    playerId,
  );
  return matchesLivePlayedRestrictionsWithTypes(playedCard, playedTypes, restrictions, {
    G,
    sourceCardId,
    playerId,
    zone: event.zone,
    skipEffectiveType: true,
  });
}

function distinctPlayedCardNameCount(
  G: Parameters<ConditionHandler>[0],
  events: Array<Extract<GameEvent, { type: 'playedCard' }>>,
): number {
  const names = new Set<string>();
  for (const event of events) {
    const name =
      event.cardSnapshot?.effectiveName ??
      event.cardSnapshot?.name ??
      findCardById(G, event.cardId)?.name;
    if (name) names.add(name);
  }
  return names.size;
}

function playedCardMatchesSnapshot(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'playedCard' }>,
  _sourceCardId: string,
  _playerId: string,
): boolean {
  const card = event.cardSnapshot ?? findCardById(G, event.cardId);
  if (!card) return false;
  const restrictions = condition.sourceRestrictions;
  if (!restrictions) return true;
  const supportedKeys = new Set(['name', 'type']);
  if (Object.keys(restrictions).some((key) => !supportedKeys.has(key))) return false;
  const snapshot = { ...card, effectiveName: event.cardSnapshot?.effectiveName };
  if (!matchesSnapshotNames(snapshot, restrictions)) return false;
  if (!matchesSnapshotAttributes(snapshot, restrictions)) return false;
  return restrictions.name !== undefined || restrictions.type !== undefined;
}

export const abilityPlayedOrRaidedCharacterThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, sourceCardId, playerId) => {
  const matchingEvents = G.turnHistory.events.filter(
    (event) =>
      isAbilityPlayedOrRaidEvent(event, playerId) &&
      playedCardMatchesSnapshot(G, condition, event, sourceCardId, playerId),
  );
  return condition.count === undefined
    ? matchingEvents.length > 0
    : compare(matchingEvents.length, condition.operator || '>=', condition.count);
};

function isAbilityPlayedOrRaidEvent(
  event: GameEvent,
  playerId: string,
): event is Extract<GameEvent, { type: 'playedCard' }> {
  if (event.type !== 'playedCard' || event.playerId !== playerId) return false;
  return isCharacterPlayedEvent(event) && hasAbilityPlayProvenance(event, playerId);
}

function isCharacterPlayedEvent(event: Extract<GameEvent, { type: 'playedCard' }>): boolean {
  return (event.cardSnapshot?.type ?? event.cardType) === 'character';
}

function hasAbilityPlayProvenance(
  event: Extract<GameEvent, { type: 'playedCard' }>,
  playerId: string,
): boolean {
  if (event.provenance?.category !== 'ability') return false;
  if (event.provenance.sourcePlayerId !== playerId) return false;
  return true;
}

export const completedRaidThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter(
    (event) =>
      event.type === 'playedCard' &&
      event.playerId === playerId &&
      event.isRaid &&
      (condition.phase === undefined || event.phase === condition.phase) &&
      playedCardMatchesSnapshot(G, condition, event, sourceCardId, playerId),
  );
  return condition.count === undefined
    ? matchingEvents.length > 0
    : compare(matchingEvents.length, condition.operator || '>=', condition.count);
};

export const abilityPlayedExactInstanceThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, sourceCardId, playerId, context) => {
  const plays = getPlayedCardEvents(G);
  const occurrence = context?.playedCardOccurrence;
  const candidates =
    occurrence !== undefined && context?.triggeringCardId === sourceCardId
      ? plays.slice(occurrence, occurrence + 1)
      : plays;
  const matchingEvents = candidates.filter(
    (event) =>
      event.cardId === sourceCardId &&
      event.playerId === playerId &&
      hasAbilityPlayProvenance(event, playerId) &&
      isCharacterPlayedEvent(event),
  );
  return condition.count === undefined
    ? matchingEvents.length > 0
    : compare(matchingEvents.length, condition.operator || '>=', condition.count);
};

export const restedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  return G.turnHistory.events.some((e) => {
    if (e.type !== 'cardRested' || String(e.cardId) !== String(sourceCardId)) return false;
    return matchesRestedCause(e, condition) && matchesRestedSourceOwner(e, condition, playerId);
  });
};

function matchesRestedCause(
  event: Extract<GameEvent, { type: 'cardRested' }>,
  condition: ConditionBranch<'historyCheck'>,
): boolean {
  const causeCategory = event.zoneChangeCause?.category ?? event.reason;
  if (condition.cause === 'ability') {
    return (
      causeCategory === 'ability' ||
      (event.reason === 'cost' && !!event.zoneChangeCause?.sourceAbilityId)
    );
  }
  return !condition.cause || causeCategory === condition.cause;
}

function matchesRestedSourceOwner(
  event: Extract<GameEvent, { type: 'cardRested' }>,
  condition: ConditionBranch<'historyCheck'>,
  playerId: string,
): boolean {
  if (!condition.sourceOwner || condition.sourceOwner === 'any') return true;
  const sourcePlayerId = event.zoneChangeCause?.sourcePlayerId;
  if (!sourcePlayerId) return false;
  if (condition.sourceOwner === 'self') return sourcePlayerId === playerId;
  return sourcePlayerId !== playerId;
}

export const paidApCostThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter((e) => {
    if (e.type !== 'paidAbilityAp' || e.playerId !== playerId) return false;
    if (condition.phase && e.phase !== condition.phase) return false;
    if (condition.paymentSource && e.paymentSource !== condition.paymentSource) return false;

    const sourceCard = findCardById(G, e.cardId);
    if (!sourceCard) return false;

    return matchesRestrictions(sourceCard, condition.restrictions, { G, sourceCardId });
  });

  if (condition.count !== undefined) {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

export const abilityActivatedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter((event) => {
    if (!isMatchingAbilityActivatedEvent(event, condition, sourceCardId, playerId)) return false;
    const sourceCard = event.sourceCardId ? findCardById(G, event.sourceCardId) : undefined;
    if (!sourceCard) return false;

    return matchesRestrictions(sourceCard, condition.restrictions, {
      G,
      sourceCardId,
      playerId,
    });
  });

  if (condition.count !== undefined) {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

function isMatchingAbilityActivatedEvent(
  event: GameEvent,
  condition: ConditionBranch<'historyCheck'>,
  sourceCardId: string,
  playerId: string,
): event is Extract<GameEvent, { type: 'abilityActivated' }> {
  if (event.type !== 'abilityActivated') return false;
  if (event.playerId !== playerId) return false;
  if (condition.timing && event.timing !== condition.timing) return false;
  if (condition.source === 'self' && event.sourceCardId !== sourceCardId) return false;
  return costIncludes(event.originalCost, condition.originalCostIncludes);
}

function costIncludes(cost: AbilityCost | undefined, expected: AbilityCost | undefined): boolean {
  if (!expected) return true;
  if (!cost) return false;

  return Object.entries(expected).every(([key, expectedValue]) => {
    if (expectedValue === undefined) return true;
    return cost[key as keyof AbilityCost] === expectedValue;
  });
}

const isExtraDrawEvent = (
  event: GameEvent,
  playerId: string,
): event is Extract<GameEvent, { type: 'extraDraw' }> =>
  event.type === 'extraDraw' && event.playerId === playerId;

function getExtraDrawEventsForPlayer(
  G: { turnHistory: { events: GameEvent[] } },
  playerId: string,
) {
  return G.turnHistory.events.filter((event) => isExtraDrawEvent(event, playerId));
}

export const performedExtraDrawThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, _sourceCardId, playerId) => {
  const matchingEvents = getExtraDrawEventsForPlayer(G, playerId);

  if (condition.count !== undefined) {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

export const triggerAbilityActivatedThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, _sourceCardId, playerId) => {
  const matchingEvents = G.turnHistory.events.filter(
    (event): event is Extract<GameEvent, { type: 'abilityActivated' }> => {
      if (event.type !== 'abilityActivated' || event.timing !== 'onTrigger') return false;

      switch (condition.targetField) {
        case 'self':
          return event.playerId === playerId;
        case 'opponent':
          return event.playerId !== playerId;
        case 'any':
        default:
          return true;
      }
    },
  );

  if (condition.count !== undefined) {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

export const chosenByAbilityThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const wasChosen = wasChosenByAbilityThisTurn(
    G,
    sourceCardId,
    playerId,
    { sourceRestrictions: condition.sourceRestrictions },
    ({ sourceCard }) =>
      matchesRestrictions(sourceCard, condition.sourceRestrictions, {
        G,
        playerId,
        sourceCardId,
        skipProtectionCheck: true,
      }),
  );

  if (condition.count !== undefined) {
    return compare(wasChosen ? 1 : 0, condition.operator || '>=', condition.count);
  }

  return wasChosen;
};

function movementSourceOwnerMatches(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  playerId: string,
  { sourceOwner, countMode }: ConditionBranch<'historyCheck'>,
): boolean {
  if (!sourceOwner || sourceOwner === 'any') return true;

  const cause = event.zoneChangeCause;
  if (countMode === 'occurrences' && cause?.sourcePlayerId) {
    return historyOwnerMatches(cause.sourcePlayerId, sourceOwner, playerId);
  }

  const owner = movementSourceCardOwner(G, cause?.sourceCardId);
  return !!owner && historyOwnerMatches(owner, sourceOwner, playerId);
}

function movementSourceCardOwner(G: Parameters<ConditionHandler>[0], sourceCardId?: string) {
  if (!sourceCardId) return undefined;
  return findCardContainer(G, sourceCardId)?.playerId ?? getLastKnownCardOwner(G, sourceCardId);
}

function movementTargetOwnerMatches(
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  playerId: string,
  targetField: 'self' | 'opponent' | 'any' | undefined,
): boolean {
  const scope = targetField ?? 'self';
  if (scope === 'any') return true;
  return scope === 'self' ? event.playerId === playerId : event.playerId !== playerId;
}

function movementPhaseMatches(
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'movedToZone' }>,
): boolean {
  return !condition.phase || event.phase === condition.phase;
}

function movementHistoryEventMatches(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: GameEvent,
  playerId: string,
): event is Extract<GameEvent, { type: 'movedToZone' }> {
  if (event.type !== 'movedToZone') return false;
  if (!movementHistoryEventBaseMatches(G, condition, event, playerId)) return false;
  if (!movementPhaseMatches(condition, event)) return false;
  return true;
}

function isAbilityCostMovement(
  cause: Extract<GameEvent, { type: 'movedToZone' }>['zoneChangeCause'],
): boolean {
  if (!cause || cause.category !== 'cost') return false;
  return cause.kind === 'paidCost' || Boolean(cause.sourceAbilityId || cause.sourceCardId);
}

// Raid activation uses the ability pipeline, but its advance is part of the
// Raid procedure (Q2376). Unfiltered movement history still sees it.
function isRaidAdvance(event: MovedToZoneEvent): boolean {
  const cause = event.zoneChangeCause;
  return (
    cause?.timing === 'onPlayed' &&
    cause.sourceCardId === event.cardId &&
    event.from === 'energyLine' &&
    event.to === 'frontLine' &&
    // History stores instance IDs, including legacy BLC and NIK spellings.
    /(?:^|-)raid(?:-activation|Activation|-active)(?:-|$)/.test(cause.sourceAbilityId ?? '')
  );
}

function matchesMovementCause(
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  condition: ConditionBranch<'historyCheck'>,
): boolean {
  if (!condition.cause) return true;
  const cause = event.zoneChangeCause;
  if (condition.cause === 'ability') {
    if (condition.countMode === 'occurrences' && isRaidAdvance(event)) return false;
    return cause?.category === 'ability' || isAbilityCostMovement(cause);
  }
  return cause?.category === condition.cause;
}

function movementHistoryEventBaseMatches(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  playerId: string,
): boolean {
  if (!movementTargetOwnerMatches(event, playerId, condition.targetField)) return false;
  if (condition.from && event.from !== condition.from) return false;
  if (condition.to && event.to !== condition.to) return false;
  if (!matchesMovementCause(event, condition)) return false;
  return movementSourceOwnerMatches(G, event, playerId, condition);
}

function movedCardMatches(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  sourceCardId: string,
  playerId: string,
): boolean {
  const restrictions =
    condition.restrictions?.cardId === 'source'
      ? { ...condition.restrictions, cardId: sourceCardId }
      : condition.restrictions;
  const movedCard = findCardById(G, event.cardId);
  if (!movedCard) return !restrictions;

  return matchesRestrictions(movedCard, restrictions, {
    G,
    sourceCardId,
    playerId,
    skipProtectionCheck: true,
  });
}

function movementSourceRestrictionsMatch(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'movedToZone' }>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!condition.sourceRestrictions) return true;

  const movementSourceCardId = event.zoneChangeCause?.sourceCardId;
  if (!movementSourceCardId) return false;

  const movementSourceCard = findCardById(G, movementSourceCardId);
  if (!movementSourceCard) return false;

  return matchesRestrictions(movementSourceCard, condition.sourceRestrictions, {
    G,
    sourceCardId,
    playerId,
    skipProtectionCheck: true,
  });
}

export const movedToZoneThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter(
    (event): event is Extract<GameEvent, { type: 'movedToZone' }> => {
      if (!movementHistoryEventMatches(G, condition, event, playerId)) return false;
      if (!movementSourceRestrictionsMatch(G, condition, event, sourceCardId, playerId))
        return false;
      return movedCardMatches(G, condition, event, sourceCardId, playerId);
    },
  );

  const count =
    condition.countMode === 'occurrences'
      ? new Set(
          matchingEvents.flatMap((event) => {
            if (!isLineMovementOccurrence(event)) return [];
            const batchId = event.zoneChangeCause?.movementBatchId;
            return batchId ? [batchId] : [];
          }),
        ).size
      : matchingEvents.length;
  if (typeof condition.count === 'number') {
    return compare(count, condition.operator || '>=', condition.count);
  }

  return count > 0;
};

const MOVEMENT_LINE_ZONES = new Set(['frontLine', 'energyLine']);

function isLineMovementOccurrence(event: Extract<GameEvent, { type: 'movedToZone' }>): boolean {
  return (
    event.zoneChangeCause?.category === 'ability' &&
    event.from !== event.to &&
    MOVEMENT_LINE_ZONES.has(event.from) &&
    MOVEMENT_LINE_ZONES.has(event.to)
  );
}

type MovedToZoneEvent = Extract<GameEvent, { type: 'movedToZone' }>;

function isOutsideMovementForOwner(
  e: MovedToZoneEvent,
  playerId: string,
  target: 'self' | 'opponent' | 'any',
): boolean {
  if (target === 'self' && e.playerId !== playerId) return false;
  if (target === 'opponent' && e.playerId === playerId) return false;
  if (
    e.phase === 'movement' &&
    (target !== 'self' || !e.turnPlayerId || e.turnPlayerId === playerId)
  )
    return false;
  return true;
}

function matchesMovedCard(
  G: GameState,
  e: MovedToZoneEvent,
  restrictions: ConditionBranch<'historyCheck'>['restrictions'],
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!restrictions) return String(e.cardId) === String(sourceCardId);
  const { type, ...otherRestrictions } = restrictions;
  if (typeof type === 'string' && e.cardType) {
    if (type !== e.cardType) return false;
    if (Object.keys(otherRestrictions).length === 0) return true;
  }
  const movedCard = findCardById(G, e.cardId);
  return !!movedCard && matchesRestrictions(movedCard, restrictions, { G, sourceCardId, playerId });
}

export const movedOutsideMovementPhaseThisTurnHandler: ConditionHandler<
  ConditionBranch<'historyCheck'>
> = (G, condition, sourceCardId, playerId) => {
  const matchingEvents = G.turnHistory.events.filter((e) => {
    if (e.type !== 'movedToZone') return false;
    if (!isOutsideMovementForOwner(e, playerId, condition.targetField ?? 'self')) return false;
    if (!MOVEMENT_LINE_ZONES.has(e.from) || !MOVEMENT_LINE_ZONES.has(e.to)) return false;
    if (e.from === e.to) return false;

    return matchesMovedCard(G, e, condition.restrictions, sourceCardId, playerId);
  });

  if (typeof condition.count === 'number') {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

function revealTargetOwnerMatches(
  event: Extract<GameEvent, { type: 'reveal' }>,
  playerId: string,
  targetField: 'self' | 'opponent' | 'any' | undefined,
): boolean {
  const scope = targetField ?? 'self';
  if (scope === 'any') return true;
  return scope === 'self' ? event.playerId === playerId : event.playerId !== playerId;
}

function revealSourceOwnerMatches(
  G: Parameters<ConditionHandler>[0],
  event: Extract<GameEvent, { type: 'reveal' }>,
  playerId: string,
  sourceOwner: 'self' | 'opponent' | 'any' | undefined,
): boolean {
  if (!sourceOwner || sourceOwner === 'any') return true;
  const sourceCardId = event.sourceCardId;
  if (!sourceCardId) return false;
  const owner =
    findCardContainer(G, sourceCardId)?.playerId ?? getLastKnownCardOwner(G, sourceCardId);
  if (!owner) return false;
  return sourceOwner === 'self' ? owner === playerId : owner !== playerId;
}

function revealSourceRestrictionsMatch(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'reveal' }>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!condition.sourceRestrictions) return true;
  if (!event.sourceCardId) return false;
  const sourceCard = findCardById(G, event.sourceCardId);
  if (!sourceCard) return false;
  return matchesRestrictions(sourceCard, condition.sourceRestrictions, {
    G,
    sourceCardId,
    playerId,
    skipProtectionCheck: true,
  });
}

function revealedCardMatches(
  G: Parameters<ConditionHandler>[0],
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'reveal' }>,
  sourceCardId: string,
  playerId: string,
): boolean {
  if (!condition.restrictions) return true;

  // Fast path: use event.cardSnapshot if present (avoids findCardContainer entirely)
  if (event.cardSnapshot) {
    const snapshot = event.cardSnapshot;
    const cardLike = {
      cardNumber: snapshot.cardNumber,
      name: snapshot.name,
      effectiveName: snapshot.effectiveName,
      power: snapshot.baseBp,
      requiredEnergy: snapshot.baseRequiredEnergy,
      apCost: snapshot.apCost,
      type: snapshot.type,
      color: snapshot.color,
      intrinsicColorIdentity: snapshot.intrinsicColorIdentity,
      affinities: snapshot.affinities ?? '',
      raidTargets: snapshot.raidTargets,
      steppedRaidTargets: snapshot.steppedRaidTargets,
      raidTargetRestrictions: snapshot.raidTargetRestrictions,
      keywords: snapshot.printedRaid ? { raid: snapshot.printedRaid } : {},
    } as unknown as CardInstance;

    return matchesRevealCardRestrictions(
      G,
      cardLike,
      snapshot.raidMetadata,
      condition.restrictions,
      {
        G,
        sourceCardId,
        playerId,
        effectiveEnergy: snapshot.effectiveRequiredEnergy,
        effectivePower: snapshot.effectiveBp,
      },
    );
  }

  // Fallback if no snapshot exists (e.g. mock events in older tests)
  const card = findCardById(G, event.cardId);
  if (!card) return false;
  return matchesRestrictions(card, condition.restrictions, { G, sourceCardId, playerId });
}

function matchesRevealCardRestrictions(
  G: Parameters<ConditionHandler>[0],
  card: CardInstance,
  raidMetadata: 'printed' | 'nonRaid' | undefined,
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
  context: Parameters<typeof matchesRestrictions>[2],
): boolean {
  if (restrictions.anyOf) {
    return restrictions.anyOf.some((branch) =>
      matchesRevealCardRestrictions(G, card, raidMetadata, branch, context),
    );
  }
  if (raidMetadata === undefined && ('hasRaid' in restrictions || 'excludeRaid' in restrictions)) {
    return false;
  }
  return matchesRestrictions(card, restrictions, context);
}

function normalizeLaterDestination(
  later: Extract<GameEvent, { type: 'movedToZone' | 'playedCard' }>,
): string {
  if (later.type === 'playedCard') return later.zone;
  const to = later.to;
  if (to === 'sideline') return 'sidelined';
  if (to === 'top' || to === 'bottom') return 'deck';
  return to;
}

function resolveRevealedCardDestination(
  G: GameState,
  event: Extract<GameEvent, { type: 'reveal' }>,
): string | undefined {
  if (event.to) return event.to;
  const eventIdx = G.turnHistory.events.indexOf(event);
  if (eventIdx === -1) return undefined;
  const later = G.turnHistory.events
    .slice(eventIdx + 1)
    .find(
      (next: GameEvent) =>
        (next.type === 'movedToZone' || next.type === 'playedCard') && next.cardId === event.cardId,
    );
  if (!later) {
    return event.deckWindow || event.from === 'deck' ? 'deck' : undefined;
  }
  return normalizeLaterDestination(
    later as Extract<GameEvent, { type: 'movedToZone' | 'playedCard' }>,
  );
}

function matchesRevealZones(
  G: GameState,
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'reveal' }>,
  expectedFrom?: string,
): boolean {
  if (expectedFrom) {
    const eventFrom = event.from ?? (event.deckWindow ? 'deck' : undefined);
    if (eventFrom !== expectedFrom) return false;
  }
  if (condition.to && resolveRevealedCardDestination(G, event) !== condition.to) return false;
  return true;
}

function matchesSingleRevealEvent(
  G: GameState,
  condition: ConditionBranch<'historyCheck'>,
  event: Extract<GameEvent, { type: 'reveal' }>,
  sourceCardId: string,
  playerId: string,
  expectedFrom?: string,
): boolean {
  if (!revealTargetOwnerMatches(event, playerId, condition.targetField)) return false;
  if (!matchesRevealZones(G, condition, event, expectedFrom)) return false;
  if (condition.timing && event.timing !== condition.timing) return false;
  if (!revealSourceOwnerMatches(G, event, playerId, condition.sourceOwner)) return false;
  if (!revealSourceRestrictionsMatch(G, condition, event, sourceCardId, playerId)) return false;
  return revealedCardMatches(G, condition, event, sourceCardId, playerId);
}

export const revealedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const expectedFrom =
    condition.from ?? (condition.value === 'revealedFromDeckThisTurn' ? 'deck' : undefined);

  const matchingEvents = G.turnHistory.events.filter(
    (event): event is Extract<GameEvent, { type: 'reveal' }> =>
      event.type === 'reveal' &&
      matchesSingleRevealEvent(G, condition, event, sourceCardId, playerId, expectedFrom),
  );

  if (typeof condition.count === 'number') {
    return compare(matchingEvents.length, condition.operator || '>=', condition.count);
  }

  return matchingEvents.length > 0;
};

export const attackedThisTurnHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const matchingEvents = G.turnHistory.events.filter(
    (event): event is Extract<GameEvent, { type: 'attackDeclared' }> => {
      if (event.type !== 'attackDeclared') return false;
      if (!historyOwnerMatches(event.playerId, condition.targetField, playerId)) return false;
      if (condition.from !== undefined && event.attackerZone !== condition.from) return false;
      const snapshot = event.cardSnapshot;
      if (
        condition.targetCardName &&
        !matchesName(snapshot as CardInstance, condition.targetCardName, {
          effectiveName: snapshot.effectiveName,
        })
      ) {
        return false;
      }
      if (!condition.restrictions) return true;
      if (!isAttackHistoryRestrictionSupported(condition.restrictions)) return false;
      const cardLike = {
        cardNumber: snapshot.cardNumber,
        name: snapshot.name,
        effectiveName: snapshot.effectiveName,
        aliases: snapshot.aliases,
        type: snapshot.type,
      } as unknown as CardInstance;
      return matchesRestrictions(cardLike, condition.restrictions, {
        G,
        sourceCardId,
        playerId,
        skipProtectionCheck: true,
      });
    },
  );

  const count =
    condition.restrictions?.uniqueProperty === 'name'
      ? new Set(
          matchingEvents.map(
            (event) => event.cardSnapshot.effectiveName ?? event.cardSnapshot.name,
          ),
        ).size
      : matchingEvents.length;
  if (typeof condition.count === 'number') {
    return compare(count, condition.operator || '>=', condition.count);
  }
  return count > 0;
};

function isAttackHistoryRestrictionSupported(
  restrictions: NonNullable<ConditionBranch<'historyCheck'>['restrictions']>,
): boolean {
  const supported = new Set(['name', 'type', 'anyOf', 'uniqueProperty']);
  return Object.keys(restrictions).every((key) => {
    if (!supported.has(key)) return false;
    if (key !== 'anyOf') return true;
    return (
      restrictions.anyOf?.every((branch) => isAttackHistoryRestrictionSupported(branch)) ?? true
    );
  });
}

type PlayedSnapshot = NonNullable<Extract<GameEvent, { type: 'playedCard' }>['cardSnapshot']>;
type HistoryRestrictions = NonNullable<ConditionBranch<'historyCheck'>['restrictions']>;

function matchesSnapshotNames(
  snapshot: PlayedSnapshot,
  restrictions: HistoryRestrictions,
): boolean {
  const options = { effectiveName: snapshot.effectiveName };
  if (restrictions.name !== undefined && !matchesName(snapshot, restrictions.name, options))
    return false;
  if (
    restrictions.excludeName !== undefined &&
    matchesName(snapshot, restrictions.excludeName, options)
  )
    return false;
  return true;
}

function matchesSnapshotAttributes(
  snapshot: PlayedSnapshot,
  restrictions: HistoryRestrictions,
): boolean {
  if (restrictions.type !== undefined && snapshot.type !== restrictions.type) return false;
  if (
    restrictions.affinity !== undefined &&
    !matchesAffinity(snapshot.affinities, restrictions.affinity)
  )
    return false;
  if (
    restrictions.notAffinity !== undefined &&
    matchesAffinity(snapshot.affinities, restrictions.notAffinity)
  )
    return false;
  return true;
}
