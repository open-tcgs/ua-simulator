import { CardInstance, GameState } from '@core-types';
import { getPlayerField } from './getPlayerField';

export function getAttacker(
  G: GameState,
  combatState: GameState['combatState'] = G.combatState,
): CardInstance | null {
  const { attackerId, attackerZone, attackerIndex, attackerCardId } = combatState;

  if (attackerId == null || (attackerZone !== 'frontLine' && attackerZone !== 'energyLine')) {
    return null;
  }

  const attackerField = getPlayerField(G, attackerId);
  const attackerContainer = attackerField[attackerZone];

  if (attackerCardId) {
    return attackerContainer.find((card) => card?.gameCardId === attackerCardId) ?? null;
  }

  return attackerIndex == null ? null : (attackerContainer[attackerIndex] ?? null);
}
