import { getPlayerField } from '../queries/getPlayerField';
import { getOpponentField } from '../queries/getOpponentField';
import { compare } from '../compare';
import { calculateAvailableEnergy } from '../mutators/updateEnergyAvailable';
import { ConditionBranch, ConditionHandler } from './types';

export const energyCheckHandler: ConditionHandler<ConditionBranch<'energyCheck'>> = (
  G,
  condition,
  _sourceCardId,
  playerId,
) => {
  const field =
    condition.targetField === 'opponent'
      ? getOpponentField(G, playerId)
      : getPlayerField(G, playerId);
  if (!condition.color) return compare(field.energyAvailable, condition.operator, condition.value);

  const fieldPlayerId = field === G.playerField ? (G.playerId ?? '0') : (G.playerTwoId ?? '1');
  const energy = calculateAvailableEnergy(G, field, fieldPlayerId, condition.color);
  return compare(energy, condition.operator, condition.value);
};
