import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { getZoneCards } from '../queries/getZoneCards';
import { findCardContainer } from '../queries/findCardContainer';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionBranch, ConditionHandler } from './types';
import { compare } from '../compare';
import { Field, GameState } from '@core-types';
import { TriggerContext } from '../types';
import { getFrontLineLimit } from '../queries/getFrontLineLimit';
import { getRecordedPlay } from '../mutators/playedCardHistory';

type ZoneCheckCondition = ConditionBranch<'zoneCheck'>;
const FIELD_LINE_CHECKS = new Set(['field', 'frontLine', 'energyLine']);

function getConditionFields(
  G: GameState,
  playerId: string,
  targetField?: ZoneCheckCondition['targetField'],
): Field[] {
  if (targetField === 'opponent') {
    return [getOpponentField(G, playerId)];
  }
  if (targetField === 'any') {
    return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  }
  return [getPlayerField(G, playerId)];
}

function getExpectedPreviousPlayerIds(
  playerId: string,
  targetField?: ZoneCheckCondition['targetField'],
): string[] {
  if (targetField === 'opponent') {
    return [playerId === '0' ? '1' : '0'];
  }
  if (targetField === 'any') {
    return [playerId, playerId === '0' ? '1' : '0'];
  }
  return [playerId];
}

function getConditionPlayerIds(
  G: GameState,
  playerId: string,
  targetField?: ZoneCheckCondition['targetField'],
): string[] {
  const selfField = getPlayerField(G, playerId);
  const opponentField = getOpponentField(G, playerId);
  const fieldPlayerId = (field: Field): string => {
    if (field === G.playerField) return G.playerId ?? playerId;
    if (field === G.playerTwoField) return G.playerTwoId ?? playerId;
    return playerId;
  };

  if (targetField === 'opponent') return [fieldPlayerId(opponentField)];
  if (targetField === 'any') return [fieldPlayerId(selfField), fieldPlayerId(opponentField)];
  return [fieldPlayerId(selfField)];
}

function previousZoneMatches(zone: string, previousZone?: string): boolean {
  if (zone === 'field') {
    return previousZone === 'frontLine' || previousZone === 'energyLine';
  }
  return previousZone === zone;
}

function sourceMatchesFieldZone(
  source: ReturnType<typeof findCardContainer>,
  targetField: Field,
): boolean {
  return (
    source?.container === targetField.frontLine || source?.container === targetField.energyLine
  );
}

function sourceMatchesCurrentZone(
  source: ReturnType<typeof findCardContainer>,
  zone: string,
  targetFields: Field[],
  sourceCardId: string,
): boolean {
  return targetFields.some((targetField) => {
    if (zone === 'field') return sourceMatchesFieldZone(source, targetField);
    if (zone === 'raidBase') {
      return (
        source?.zone === 'under' &&
        [...targetField.frontLine, ...targetField.energyLine].some(
          (host) =>
            host?.isRaided &&
            host.gameCardId === source.parentCardId &&
            host.raidedCard === sourceCardId,
        )
      );
    }
    return source?.container === getZoneCards(targetField, zone);
  });
}

function compareZoneMatch(matches: boolean, operator?: ZoneCheckCondition['operator']): boolean {
  if (operator === '!=') return !matches;
  if (operator && operator !== '==') return compare(matches ? 1 : 0, operator, 1);
  return matches;
}

function getTriggeringPlay(G: GameState, context?: TriggerContext) {
  if (!context?.triggeringCardId) return undefined;
  const play = getRecordedPlay(G, context.triggeringCardId, context.playedCardOccurrence);
  return play?.playerId === context.playerId ? play : undefined;
}

function getTriggerDestinationZone(G: GameState, context?: TriggerContext): string | undefined {
  return context?.destinationZone ?? getTriggeringPlay(G, context)?.zone;
}

function checkOtherLinePlay(
  G: GameState,
  condition: ZoneCheckCondition,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  const { operator, targetField } = condition;
  const play = getTriggeringPlay(G, context);
  if (!play || !previousZoneMatches('field', play.zone)) return false;
  if (targetField && !getConditionPlayerIds(G, playerId, targetField).includes(play.playerId))
    return false;
  const source = findCardContainer(G, sourceCardId);
  if (!source || !sourceMatchesFieldZone(source, getPlayerField(G, playerId))) return false;
  return compareZoneMatch(play.zone !== source.zone, operator);
}

function matchesPreviousZone(zone: string, players: string[], context?: TriggerContext): boolean {
  return (
    previousZoneMatches(zone, context?.previousZone) &&
    !!context?.previousPlayerId &&
    players.includes(context.previousPlayerId)
  );
}

function checkRaidObserverLine(
  zone: string,
  sourceCardId: string,
  players: string[],
  context?: TriggerContext,
): boolean | undefined {
  if (!context || !FIELD_LINE_CHECKS.has(zone)) return undefined;
  const origin = context.raidObserverOrigin;
  if (origin?.cardId !== sourceCardId) return undefined;
  return players.includes(context.playerId) && previousZoneMatches(zone, origin.zone);
}

function checkSourceZone(
  G: GameState,
  condition: ZoneCheckCondition,
  sourceCardId: string,
  playerId: string,
  context?: TriggerContext,
): boolean {
  if (condition.checkProperty === 'destinationZone') {
    return compareZoneMatch(
      previousZoneMatches(condition.value, getTriggerDestinationZone(G, context)),
      condition.operator,
    );
  }
  const zone = condition.value as string;
  const targetFields = getConditionFields(G, playerId, condition.targetField);
  const source = findCardContainer(G, sourceCardId);

  const expectedPrevPlayerIds = getExpectedPreviousPlayerIds(playerId, condition.targetField);
  const matchesPrevious = matchesPreviousZone(zone, expectedPrevPlayerIds, context);
  if (condition.checkProperty === 'previousZone') {
    return compareZoneMatch(matchesPrevious, condition.operator);
  }
  const raidLineMatch = checkRaidObserverLine(zone, sourceCardId, expectedPrevPlayerIds, context);
  if (raidLineMatch !== undefined) return compareZoneMatch(raidLineMatch, condition.operator);
  const matchesCurrent = sourceMatchesCurrentZone(source, zone, targetFields, sourceCardId);
  return compareZoneMatch(matchesCurrent || matchesPrevious, condition.operator);
}

function getZoneCardsForCheck(
  G: GameState,
  condition: ZoneCheckCondition,
  sourceCardId: string,
  playerId: string,
) {
  const zone = condition.value as string;

  if (zone === 'field') {
    return getConditionFields(G, playerId, condition.targetField).flatMap((targetField) => [
      ...targetField.frontLine,
      ...targetField.energyLine,
    ]);
  }

  return getConditionFields(G, playerId, condition.targetField).flatMap((targetField) =>
    getZoneCards(targetField, zone),
  );
}

export const zoneCheckHandler: ConditionHandler<ZoneCheckCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  if (condition.value === 'otherLine') {
    if (
      condition.checkProperty !== 'destinationZone' ||
      condition.count !== undefined ||
      condition.countReference
    )
      return false;
    return checkOtherLinePlay(G, condition, sourceCardId, playerId, context);
  }
  if (condition.count !== undefined) {
    const totalCards = getZoneCardsForCheck(G, condition, sourceCardId, playerId).filter((card) =>
      matchesRestrictions(card, condition.restrictions, {
        G,
        playerId,
        sourceCardId,
        skipProtectionCheck: true,
      }),
    ).length;
    return compare(totalCards, condition.operator ?? '==', condition.count);
  }

  if (condition.countReference === 'frontLineLimit') {
    const totalCards = getZoneCardsForCheck(G, condition, sourceCardId, playerId).length;
    const capacity = getConditionPlayerIds(G, playerId, condition.targetField).reduce(
      (total, targetPlayerId) => total + getFrontLineLimit(G, targetPlayerId),
      0,
    );
    return compare(totalCards, condition.operator ?? '==', capacity);
  }

  return checkSourceZone(G, condition, sourceCardId, playerId, context);
};
