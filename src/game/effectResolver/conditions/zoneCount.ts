import { getVirtualZoneCountBonus } from '../queries/virtualZoneCountBonus';
import { CardInstance, Field, Zones } from '@core-types';
import { compare } from '../compare';
import { getOpponentField } from '../queries/getOpponentField';
import { getPlayerField } from '../queries/getPlayerField';
import { matchesRestrictions } from '../queries/matchesRestrictions';
import { ConditionBranch, ConditionHandler } from './types';
import { getCountContribution } from '../queries/countContribution';

type ZoneCountCondition = ConditionBranch<'zoneCount'>;
type ZoneCountField = NonNullable<ZoneCountCondition['fields']>[number];

function getZoneCards(field: Field, zone: Zones): CardInstance[] {
  switch (zone) {
    case 'frontLine':
      return field.frontLine;
    case 'energyLine':
      return field.energyLine;
    case 'removal':
      return field.removal;
    case 'hand':
      return field.hand;
    case 'deck':
      return field.deck;
    case 'sidelined':
      return field.sidelined;
    case 'life':
      return field.life;
    case 'under':
      return [...field.frontLine, ...field.energyLine].flatMap((card) => card.cardsUnder ?? []);
  }
}

function getFields(G: Parameters<ConditionHandler>[0], playerId: string, fields: ZoneCountField[]) {
  return fields.map((field) =>
    field === 'opponent' ? getOpponentField(G, playerId) : getPlayerField(G, playerId),
  );
}

export const zoneCountHandler: ConditionHandler<ZoneCountCondition> = (
  G,
  condition,
  sourceCardId,
  playerId,
) => {
  const fields = condition.fields ?? ['self'];
  const matchingCards = getFields(G, playerId, fields).flatMap((field) => {
    const cards = condition.zones.flatMap((zone) => getZoneCards(field, zone));
    return condition.restrictions
      ? cards.filter((card) =>
          matchesRestrictions(card, condition.restrictions, { G, sourceCardId }),
        )
      : cards;
  });
  const contribution = getCountContribution(
    G,
    playerId,
    sourceCardId,
    matchingCards,
    condition.restrictions,
  );

  const virtualBonus =
    fields.includes('self') && condition.zones.includes('sidelined')
      ? getVirtualZoneCountBonus(G, playerId, 'sidelined', condition.restrictions)
      : 0;
  return compare(
    matchingCards.length + contribution + virtualBonus,
    condition.operator,
    condition.value,
  );
};
