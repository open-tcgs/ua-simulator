import type { ConditionHandler } from '../types';

export const characterDealtDamageHandler: ConditionHandler = (G, condition, _source, playerId) => {
  if (condition.type !== 'historyCheck') return false;
  const total = G.turnHistory.events.reduce(
    (count, event) =>
      event.type === 'lifeDamageTaken' &&
      event.dealer?.playerId === playerId &&
      event.playerId !== playerId
        ? count + event.count
        : count,
    0,
  );
  return total >= (condition.count ?? 1);
};
