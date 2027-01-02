import type { UnderCardMovement } from '../../types/gameEvent/underCardMovement';
import type { RevealCause } from '../../types/gameEvent/reveal';
import { z } from 'zod';
import { StageSchema } from '@core-types';
import type { CardsUnder, GameState, EffectAction, TurnPhase, ZoneChangeCause } from '@core-types';
import type { AbilityTiming } from '../../types/abilities/timing';
import type { CardAbility } from '../../types/actions/publicTypes';
import * as queries from './queries';
import * as combatEngine from './logic/combat';
/*
export type IGameInterface = {
  [K in keyof typeof functions]: typeof functions[K];
};
*/
export type Queries = {
  [K in keyof typeof queries]: (typeof queries)[K];
};

export type CombatEngine = {
  [K in keyof typeof combatEngine]: (typeof combatEngine)[K];
};

export interface TriggerContext {
  playerId: string;
  abilityDraw?: { recipientId: string; controllerId: string; count: number };
  revealCause?: RevealCause;
  underCardMovement?: UnderCardMovement;
  turnPlayerId?: string;
  sourceCardId?: string;
  triggeringCardId?: string;
  /** Zero-based ordinal among playedCard events in the current turn. */
  playedCardOccurrence?: number;
  /** Original zone quoted while checking admission for sourceCardId. */
  proposedPlaySourceZone?: string;
  /** The top card of the Raid completed by this trigger dispatch. */
  completedRaidCardId?: string;
  /** The field card covered by this Raid and its line immediately before placement. */
  raidObserverOrigin?: { cardId: string; zone: 'frontLine' | 'energyLine'; abilityIds: string[] };
  /** Effective BP of the direct base immediately before this Raid. */
  raidBasePower?: number;
  targetCardId?: string;
  battleResult?: 'win' | 'loss' | 'notBlocked';
  attackerCardId?: string;
  blockerCardId?: string;
  specificAbilityId?: string;
  raidedCardId?: string;
  restrictToSource?: boolean;
  correlationId?: string;
  previousZone?: string;
  phase?: TurnPhase;
  previousPlayerId?: string;
  reason?: 'battle' | 'ability' | 'cost';
  zoneChangeCause?: ZoneChangeCause;
  movementBatchId?: string;
  causeCardId?: string;
  bpChangeSourceCardId?: string;
  bpChangeSourcePlayerId?: string;
  bpChangeAmount?: number;
  bpChangeKind?: 'increase' | 'decrease';
  destinationZone?: string;
  /** Present only for the mandatory Raid-top return-to-hand replacement. */
  returnedTopId?: string;
  /** Exact direct Raid base captured before stack splitting. */
  directBaseId?: string;
  /** Zone occupied by the exact direct base after the full stack split. */
  directBaseResultingZone?: string;
  /** Face-down cards under the returned top, snapshotted before the split. */
  priorHiddenAttachedCards?: CardsUnder[];
  priorHiddenAttachedCount?: number;
  /** Guards the post-return timing against ordinary hand movement. */
  wasRaidTopReturnReplacement?: boolean;
  triggeringCardPreviousState?: {
    isRaided?: boolean;
    /** Exact direct base and immutable printed abilities captured before departure. */
    raidBaseCardId?: string;
    raidBaseAbilities?: CardAbility[];
    /** Exact private/hidden attachment instances before this departure split. */
    privateUnderCardIds?: string[];
    cardsUnder?: CardsUnder[];
  };
  preconfirmedOptional?: boolean;
  accumulatedValues?: {
    energySum?: number;
  };
  /** Target-selection results captured by a scheduled delayed ability. */
  carriedActionResults?: Record<string, string[]>;
  /** Previous confirmed targets for the current action's lastChosen conditions. */
  lastChosenConditionTargetIds?: string[];
}

export const ResolutionResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('COMPLETE'),
    playerId: z.string(),
    initialCount: z.number().optional(),
    stage: z.never().optional(),
  }),
  z.object({
    status: z.literal('WAITING_FOR_INPUT'),
    playerId: z.string(),
    initialCount: z.number().optional(),
    stage: StageSchema,
  }),
  z.object({
    status: z.literal('INVALID'),
    playerId: z.string(),
    initialCount: z.number().optional(),
    stage: z.never().optional(),
  }),
]);

export type ResolutionResult = z.infer<typeof ResolutionResultSchema>;

export type CombatResolutionResult = ResolutionResult & {
  battleResult?: 'win' | 'loss' | 'notBlocked';
  impactDamageDealt?: boolean;
  abilitiesTriggered?: boolean;
  combatEnded?: boolean;
  invalid?: boolean;
};

export type ExecuteActionsFn = (
  G: GameState,
  actions: EffectAction[],
  sourceCardId: string,
  playerId: string,
  initialCount?: number,
  context?: TriggerContext,
) => number | ResolutionResult;

export interface ResolverContext {
  executeActions?: ExecuteActionsFn;
  triggerContext?: TriggerContext;
  /** Controller of the ability/action currently being resolved. */
  resolvingPlayerId?: string;
  /** Exact ability ID resolving. */
  sourceAbilityId?: string;
  /** Exact ability timing resolving. */
  sourceTiming?: AbilityTiming;
}

export function isResolutionResult(val: unknown): val is ResolutionResult {
  return ResolutionResultSchema.safeParse(val).success;
}

export function isCombatResolutionResult(val: unknown): val is CombatResolutionResult {
  return isResolutionResult(val);
}
