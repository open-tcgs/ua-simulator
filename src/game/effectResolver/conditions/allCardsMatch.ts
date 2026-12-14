import { GameState, Field } from '@core-types';
import { getOpponentField } from '../queries/getOpponentField';
import { getPlayerField } from '../queries/getPlayerField';
import { getZoneCards } from '../queries/getZoneCards';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionBranch, ConditionHandler } from './types';

type AllCardsMatchCondition = ConditionBranch<'allCardsMatch'>;

function getConditionFields(
  G: GameState,
  playerId: string,
  targetField?: AllCardsMatchCondition['targetField'],
): Field[] {
  if (targetField === 'opponent') return [getOpponentField(G, playerId)];
  if (targetField === 'any') return [getPlayerField(G, playerId), getOpponentField(G, playerId)];
  return [getPlayerField(G, playerId)];
}

export const allCardsMatchHandler: ConditionHandler<AllCardsMatchCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const zones = condition.zones?.length ? condition.zones : ['frontLine', 'energyLine'];
  const cards = getConditionFields(G, playerId, condition.targetField).flatMap((field) =>
    zones.flatMap((zone) => getZoneCards(field, zone)),
  );

  return cards.every((card) =>
    matchesRestrictions(card, condition.restrictions, {
      G,
      playerId,
      sourceCardId,
      skipProtectionCheck: true,
    }),
  );
};
