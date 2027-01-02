import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import type { CardInstance, GameEvent, GameState } from '@core-types';
import { appendPlayedCard } from '../../../mutators/playedCardHistory';
import { resolveTurnPhase } from '../../../../turnPhase';
import {
  getEffectiveCardName,
  getRecordedCardAliases,
} from '../../../queries/getEffectiveCardName';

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
    cardType: resolveCardDefinition(card).type,
    isRaid: true,
    handUse,
    originalSourceZone,
    phase: resolveTurnPhase(G),
    ...(playedAsTypes && { playedAsTypes }),
    ...(apCostPaid !== undefined && { apCostPaid }),
    ...(provenance && { provenance }),
    cardSnapshot: {
      cardNumber: card.cardNumber,
      name: resolveCardDefinition(card).name,
      effectiveName: getEffectiveCardName(G, card, playerId),
      aliases: getRecordedCardAliases(G, card, playerId)?.slice(),
      type: resolveCardDefinition(card).type,
      affinities: resolveCardDefinition(card).affinities,
    },
  });
}
