import { AggregateCountSource } from '@core-types';
import { getSavedActionResult } from '../../actions/saveActionResult';
import { compare } from '../compare';
import { resolveSelectedCardAggregateCount } from '../queries/resolveSelectedCardAggregateCount';
import { ConditionBranch, ConditionHandler } from './types';

export const savedResultZoneAggregateCountHandler: ConditionHandler<
  ConditionBranch<'savedResultZoneAggregateCount'>
> = (G, condition, sourceCardId, playerId) => {
  const count = resolveSelectedCardAggregateCount(
    G,
    playerId,
    {
      selectedSources: [
        {
          source: 'selectedCards',
          cardIds: getSavedActionResult(G, condition.resultKey),
          restrictions: condition.restrictions,
        },
      ],
      aggregateSources: [
        {
          source: 'fieldCount',
          targetField: condition.targetField ?? 'self',
          zones: condition.zones,
          restrictions: condition.restrictions,
        } as AggregateCountSource,
      ],
      mode: condition.mode,
      distinctBy: condition.distinctBy,
    },
    sourceCardId,
  );

  return compare(count, condition.operator, condition.value);
};
