import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState, PlayLookedCardsAction } from '@core-types';
import { canEnterFieldZone } from '../queries/canEnterFieldZone';
import { canPlayCard } from '../queries/canPlayCard';
import { getPlayerField } from '../queries/getPlayerField';
import { getTurnPlayerId } from '../queries/getTurnPlayerId';

export function canUseHeldLookedCard(
  G: GameState,
  card: CardInstance,
  playerId: string,
  action: PlayLookedCardsAction,
): boolean {
  if (getTurnPlayerId(G) !== playerId) return false;
  if (
    !canPlayCard(G, getPlayerField(G, playerId), card, playerId, {
      ignoreAp: action.restrictions?.ignoreAp,
      ignoreEnergy: action.restrictions?.ignoreEnergy,
      sourceZone: 'deck',
    })
  ) {
    return false;
  }
  if (resolveCardDefinition(card).type === 'event') return true;
  return (
    canEnterFieldZone(G, card, playerId, 'frontLine') ||
    canEnterFieldZone(G, card, playerId, 'energyLine')
  );
}
