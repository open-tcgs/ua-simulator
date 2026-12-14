import type { AbilityCost, CardCondition, CardInstanceId } from '../..';
import type { CardRestrictions } from '../../rules/restrictions';

export interface TargetingTax {
  cardId: CardInstanceId;
  tax: {
    cost?: AbilityCost;
    conditions?: CardCondition[];
    restrictions?: CardRestrictions;
  };
}
