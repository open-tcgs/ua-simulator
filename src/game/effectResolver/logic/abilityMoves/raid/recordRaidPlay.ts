import type { CardInstance, GameEvent, GameState } from '@core-types';
import { appendPlayedCard } from '../../../mutators/playedCardHistory';
import { resolveTurnPhase } from '../../../../turnPhase';
import { getEffectiveCardName } from '../../../queries/getEffectiveCardName';

export function recordRaidPlay(
  G: GameState,
  card: CardInstance,
  playerId: string,
  zone: 'frontLine' | 'energyLine',
  details: Pick<
    Extract<GameEvent, { type: 'playedCard' }>,
    'originalSourceZone' | 'playedAsTypes' | 'apCostPaid' | 'provenance' | 'handUse'
  >,
): number {
  const { originalSourceZone, playedAsTypes, apCostPaid, provenance, handUse = false } = details;
  return appendPlayedCard(G, {
    type: 'playedCard',
    cardId: card.gameCardId,
    playerId,
    zone,
    cardType: card.type,
    isRaid: true,
    handUse,
    originalSourceZone,
    phase: resolveTurnPhase(G),
    ...(playedAsTypes && { playedAsTypes }),
    ...(apCostPaid !== undefined && { apCostPaid }),
    ...(provenance && { provenance }),
    cardSnapshot: {
      cardNumber: card.cardNumber,
      name: card.name,
      effectiveName: getEffectiveCardName(G, card, playerId),
      aliases: card.aliases,
      type: card.type,
      affinities: card.affinities,
    },
  });
}
