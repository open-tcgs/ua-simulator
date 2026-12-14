import type { ActionRestriction } from './hasActionRestriction';
import type { MovedThisTurnRestriction } from './movedThisTurn';
import type { RestedThisTurnRestriction } from './restedThisTurn';
import type { SelectionStatSumMax } from './selectionStatSumMax';
import type { SelectionStatSumMin } from './selectionStatSumMin';
import type { Operator, Zones, ZoneAggregateAttribute, ZoneAggregateZone } from '../../primitives';
import type { AbilityTiming, TriggerType } from '../../abilities';
import type { CardType, CardColor, CardVisibility } from '../../card';
import type { DynamicSharedCountSource, AggregateCountSource } from '../../abilities/counts';
import type { DynamicThreshold } from './dynamicBpMax';
import type { Keyword } from '../../primitives';
import type {
  NamePattern,
  StatComparison,
  LastMovedCardComparableAttribute,
  ChosenCardComparableProperty,
  SourceCardComparableProperty,
} from './shared';
import type { RaidEventRestrictions } from './raidEvent';
import type { DynamicCount } from '../../abilities/counts/schema';
export interface RecursiveCardRestrictions extends RaidEventRestrictions {
  color?: CardColor[];
  apMin?: number;
  apMax?: number;
  energyMax?: number;
  type?: CardType;
  bpMin?: number;
  name?: NamePattern | NamePattern[];
  maxSelection?: number;
  minSelection?: number;
  selectionRequiredEnergyMin?: number;
  selectionStatSumMin?: SelectionStatSumMin;
  selectionStatSumMax?: SelectionStatSumMax;
  allowedSelectionCounts?: number[];
  zones?: Zones[];
  hasTriggerType?: TriggerType;
  excludeTriggerTypes?: TriggerType[];
  hasAnyTrigger?: boolean;
  hasPrintedAbilityTiming?: AbilityTiming | AbilityTiming[];
  hasEffectiveKeyword?: Keyword;
  hasEffectiveKeywordValue?: number;
  onlyTurnPlayed?: boolean;
  excludeSource?: boolean;
  isSource?: boolean;
  bpMax?: number;
  excludeRaid?: boolean;
  hasRaid?: boolean;
  affinity?: string;
  affinityOtherThan?: string;
  notAffinity?: string;
  excludeName?: NamePattern | NamePattern[];
  energyMin?: number;
  baseRequiredEnergyMin?: number;
  baseRequiredEnergyMax?: number;
  sourceType?: CardType;
  uniqueProperty?: string;
  matchesRaidSource?: boolean;
  savedResultKey?: string;
  excludeSavedResultKey?: string;
  dynamicBpMax?:
    | { source: 'dynamicCount'; count: DynamicCount }
    | {
        baseValue: number;
        perCount: number;
        source: DynamicSharedCountSource;
        restrictions?: RecursiveCardRestrictions;
      }
    | {
        baseValue: number;
        perCount: number;
        source: 'zoneAggregate';
        zone: ZoneAggregateZone;
        targetField?: 'self' | 'opponent' | 'any';
        mode?: 'count' | 'distinct';
        distinctBy?: ZoneAggregateAttribute;
        restrictions?: RecursiveCardRestrictions;
      }
    | {
        baseValue: number;
        perCount: number;
        source: 'savedResultZoneAggregate';
        resultKey: string;
        zones?: Array<'frontLine' | 'energyLine'>;
        targetField?: 'self' | 'opponent' | 'any';
        mode?: 'count' | 'distinct';
        distinctBy?: ZoneAggregateAttribute;
        restrictions?: RecursiveCardRestrictions;
      }
    | {
        baseValue: number;
        sources: Array<
          | {
              perCount: number;
              source: DynamicSharedCountSource;
              restrictions?: RecursiveCardRestrictions;
            }
          | {
              perCount: number;
              source: 'zoneAggregate';
              zone: ZoneAggregateZone;
              targetField?: 'self' | 'opponent' | 'any';
              mode?: 'count' | 'distinct';
              distinctBy?: ZoneAggregateAttribute;
              restrictions?: RecursiveCardRestrictions;
            }
          | {
              perCount: number;
              source: 'savedResultZoneAggregate';
              resultKey: string;
              zones?: Array<'frontLine' | 'energyLine'>;
              targetField?: 'self' | 'opponent' | 'any';
              mode?: 'count' | 'distinct';
              distinctBy?: ZoneAggregateAttribute;
              restrictions?: RecursiveCardRestrictions;
            }
          | (AggregateCountSource & {
              perCount: number;
            })
        >;
      }
    | {
        source: 'savedBpReference';
        resultKey: string;
        multiplier?: number;
      }
    | {
        source: 'savedResultBpSum';
        resultKey: string;
      }
    | {
        source: 'lastMovedCard';
        attribute: 'requiredEnergy' | 'power' | 'apCost' | 'currentBp';
        multiplier?: number;
      }
    | {
        source: 'sourceCurrentBp';
        offset?: number;
        multiplier?: number;
      };
  targetField?: 'self' | 'opponent' | 'any';
  anyOf?: RecursiveCardRestrictions[];
  hasAttackedThisTurn?: boolean;
  currentAttacker?: boolean;
  isResting?: boolean;
  cardId?: string | string[];
  cardNumber?: string | string[];
  energyGenerationMax?: number;
  effectiveEnergyGenerationMax?: number;
  baseEnergyGenerationMax?: number;
  hasAnyAffinity?: boolean;
  hasActionRestriction?: ActionRestriction;
  sameLine?: boolean;
  sameLineAsSavedResult?: string;
  notNamedOnField?: boolean;
  restedThisTurn?: RestedThisTurnRestriction;
  movedThisTurn?: MovedThisTurnRestriction;
  frozen?: boolean;
  effectiveRequiredEnergyMin?: number;
  effectiveRequiredEnergyMax?: number;
  effectiveRequiredEnergyMaxDynamic?: DynamicThreshold;
  returnBaseToHand?: boolean;
  ignoreEnergy?: boolean;
  fulfillsRequiredEnergy?: boolean;
  canRaid?: boolean;
  ignoreAp?: boolean;
  isRaided?: boolean;
  visibility?: CardVisibility;
  baseBpMin?: number;
  baseBpMax?: number;
  bpBelowBase?: boolean;
  statComparisons?: StatComparison[];
  matchesLastMovedCardAnyOf?: LastMovedCardComparableAttribute[];
  chosenByAbilityThisTurn?: {
    expected?: boolean;
    sourceRestrictions?: RecursiveCardRestrictions;
    sourceAbilityId?: string;
  };
  matchesChosenCardProperties?: ChosenCardComparableProperty[];
  excludesChosenCardProperties?: ChosenCardComparableProperty[];
  matchesSourceCardProperties?: SourceCardComparableProperty[];
  cardsUnderCount?: {
    operator: Operator;
    value: number;
    visibility?: CardVisibility;
  };
  matchesSavedScalarRequiredEnergy?: {
    resultKey: string;
  };
}
