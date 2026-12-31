import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { LifeDamageTakenEvent } from '../../../types/gameEvent/lifeDamageTaken';
import type { GameState } from '../../../types/gameState/state';
import { getAttacker } from './getAttacker';
import { getPlayerField } from './getPlayerField';

export function getFieldCharacterDamageDealer(
  G: GameState,
  playerId: string,
  cardId: string,
): LifeDamageTakenEvent['dealer'] {
  const field = getPlayerField(G, playerId);
  const isDealer = (card: (typeof field.frontLine)[number]) =>
    card?.gameCardId === cardId && resolveCardDefinition(card).type === 'character';
  if (field.frontLine.some(isDealer) || field.energyLine.some(isDealer)) {
    return { cardId, playerId };
  }
  return undefined;
}

export function getCombatDamageDealer(G: GameState): LifeDamageTakenEvent['dealer'] {
  const { attackerId, attackerCardId } = G.combatState;
  const cardId = attackerCardId ?? getAttacker(G)?.gameCardId;
  return attackerId && cardId ? getFieldCharacterDamageDealer(G, attackerId, cardId) : undefined;
}
