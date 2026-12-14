import type { GameEvent, GameState } from '@core-types';
import { getPlayedCardEvents, isHandUse } from '../../mutators/playedCardHistory';
import type { ConditionBranch, ConditionHandler } from '../types';

type PlayedCardEvent = Extract<GameEvent, { type: 'playedCard' }>;
type HandUseMatch = NonNullable<ConditionBranch<'historyCheck'>['handUseMatch']>;

type PlayAnchor = { occurrence: number; cardId: string };

function matchesAnchor(
  event: PlayedCardEvent | undefined,
  playerId: string,
  anchor: PlayAnchor,
): boolean {
  return event?.cardId === anchor.cardId && event.playerId === playerId;
}

function previousUse(
  G: GameState,
  playerId: string,
  anchor?: PlayAnchor,
): PlayedCardEvent | undefined {
  const plays = getPlayedCardEvents(G);
  const end = anchor?.occurrence ?? plays.length;
  if (anchor && !matchesAnchor(plays[end], playerId, anchor)) return undefined;
  for (let i = end - 1; i >= 0; i--) {
    const event = plays[i];
    if (event.playerId !== playerId) continue;
    const used = isHandUse(event);
    if (used !== false) return used ? event : undefined;
  }
}

function matchesUse(event: PlayedCardEvent, filter: HandUseMatch): boolean {
  if (filter.raid !== undefined && event.isRaid !== filter.raid) return false;
  const facts = event.handUse || undefined;
  if (filter.requiredEnergyMin !== undefined) {
    if (!facts || facts.requiredEnergy < filter.requiredEnergyMin) return false;
  }
  return matchesHandUseName(event, facts, filter.name);
}

function matchesHandUseName(
  event: PlayedCardEvent,
  facts: Exclude<PlayedCardEvent['handUse'], false>,
  name: string,
): boolean {
  if (facts) return facts.name === name || facts.aliases?.includes(name) === true;
  const snapshot = event.cardSnapshot;
  if (!snapshot) return false;
  const effectiveName = snapshot.effectiveName ?? snapshot.name;
  if (effectiveName === name) return true;
  return name !== snapshot.name && snapshot.aliases?.includes(name) === true;
}

export const previousHandUseHandler: ConditionHandler<ConditionBranch<'historyCheck'>> = (
  G,
  condition,
  sourceCardId,
  playerId,
  context,
) => {
  const filter = condition.handUseMatch;
  if (!filter) return false;
  const occurrence = context?.playedCardOccurrence;
  if (filter.beforeSourcePlay && occurrence === undefined) return false;
  const anchor =
    filter.beforeSourcePlay && occurrence !== undefined
      ? { occurrence, cardId: sourceCardId }
      : undefined;
  const event = previousUse(G, playerId, anchor);
  return !!event && matchesUse(event, filter);
};
