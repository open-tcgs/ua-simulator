import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import { resolveTurnPhase } from '../../turnPhase';
import type { CardInstance, GameState, PlayedCardEvent } from '@core-types';
import {
  getEffectiveCardName,
  getRecordedCardAliases,
} from '../queries/getEffectiveCardName';
import { getEffectiveRequiredEnergy } from '../queries/getEffectiveRequiredEnergy';

export type HandUse = NonNullable<PlayedCardEvent['handUse']>;

export function isHandUse(event: PlayedCardEvent): boolean | undefined {
  if (event.handUse !== undefined) return event.handUse !== false;
  // Old events can prove a normal hand play. Other hand plays need an explicit recorded fact.
  const origin = event.originalSourceZone;
  if (!origin || origin === 'resolution' || origin === 'revealed') return undefined;
  if (origin !== 'hand') return false;
  return event.provenance?.category === 'rule' ? true : undefined;
}

export function getPlayedCardEvents(G: GameState): PlayedCardEvent[] {
  return G.turnHistory.events.filter((entry) => entry.type === 'playedCard');
}

export function getRecordedPlay(
  G: GameState,
  cardId: string,
  occurrence?: number,
): PlayedCardEvent | undefined {
  if (occurrence === undefined) return undefined;
  const event = getPlayedCardEvents(G)[occurrence];
  return event?.cardId === cardId ? event : undefined;
}

export function getRecordedPlaySourceZone(
  G: GameState,
  sourceCardId: string,
  occurrence?: number,
): string | undefined {
  return getRecordedPlay(G, sourceCardId, occurrence)?.originalSourceZone;
}

export function captureHandUse(
  G: GameState,
  card: CardInstance,
  playerId: string,
  sourceZone: string,
  mode: 'play' | 'raid' | 'effect',
  raidBaseCardId?: string,
): HandUse {
  if (sourceZone !== 'hand' || (mode === 'effect' && resolveCardDefinition(card).type !== 'event'))
    return false;
  const name = getEffectiveCardName(G, card, playerId);
  return {
    name,
    aliases: getRecordedCardAliases(G, card, playerId)?.filter(
      (alias) =>
        name === resolveCardDefinition(card).name || alias !== resolveCardDefinition(card).name,
    ),
    requiredEnergy: getEffectiveRequiredEnergy(
      G,
      card,
      playerId,
      undefined,
      mode === 'raid' ? 'raid' : 'play',
      raidBaseCardId,
    ),
  };
}

type OrdinaryPlayFacts = Omit<
  PlayedCardEvent,
  'type' | 'cardId' | 'cardType' | 'cardSnapshot' | 'phase' | 'isRaid' | 'handUse'
> & { handUse: HandUse };

export function createOrdinaryPlayedCardEvent(
  G: GameState,
  card: CardInstance,
  facts: OrdinaryPlayFacts,
): PlayedCardEvent & { handUse: HandUse } {
  const definition = resolveCardDefinition(card);
  return {
    ...facts,
    type: 'playedCard',
    cardId: card.gameCardId,
    cardType: definition.type,
    phase: resolveTurnPhase(G),
    isRaid: false,
    cardSnapshot: {
      cardNumber: card.cardNumber,
      name: definition.name,
      effectiveName: getEffectiveCardName(G, card, facts.playerId),
      aliases: getRecordedCardAliases(G, card, facts.playerId)?.slice(),
      type: definition.type,
      affinities: definition.affinities,
    },
  };
}

export function appendPlayedCard(
  G: GameState,
  event: PlayedCardEvent & { handUse: HandUse },
): number {
  const occurrence = getPlayedCardEvents(G).length;
  G.turnHistory.events.push(event);
  return occurrence;
}
