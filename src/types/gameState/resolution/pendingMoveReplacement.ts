import type { ResolutionDecisionToken } from './resolutionDecision';
import type { EffectAction, CardInstanceId } from '../../';
import type { CardAbility } from '../../actions/publicTypes';
import type { ZoneChangeCause } from '../../primitives/zoneChangeCause';
import type { DepartureReplacementCost } from '../../actions/replacementEffect';

export interface PendingMoveReplacement {
  originalMove: {
    cardId: CardInstanceId;
    toZone: string;
    sourceCardId?: CardInstanceId;
    cause?: ZoneChangeCause;
    moveLocation?: 'top' | 'bottom';
    faceUpTopCard?: boolean;
    actionIndex?: number;
    turnPlayerId?: string;
    privateGroupDestinationId?: CardInstanceId;
  };
  replacement: {
    sourceCardId: CardInstanceId;
    abilityId: string;
    playerId: string;
    validReplacementCardIds: CardInstanceId[];
    effectType:
      | 'removeSelfInstead'
      | 'sidelineHandCardInstead'
      | 'sidelineOtherInstead'
      | 'raidTopSidelineInstead'
      | 'sidelineRaidTopInstead'
      | 'underCardSidelineInstead'
      | 'moveToEnergyInstead'
      | 'placeTopDeckUnderInstead'
      | 'sidelineLifeCardInstead'
      | 'sidelineSourceInstead'
      | 'sidelineRaidBaseInstead';
    destinationZone?: string;
    directRaidBaseCardId?: CardInstanceId;
    /** Immutable provider definition captured when the offer was created. */
    providerAbility?: CardAbility;
    replacementCost?: DepartureReplacementCost;
  };
  /** Private hand choices for a replacement payment, committed as one cost. */
  selectedPaymentCardIds?: CardInstanceId[];
  /** New sideline-payment offers reserve the provider while paying. */
  phase?: 'offered' | 'paying';
  /** Resumes a paid replacement after a nested BP-zero departure settles. */
  paidReplacementContinuation?: {
    pending: PendingMoveReplacement;
    positiveFieldCardIds: CardInstanceId[];
    attemptedCardIds: CardInstanceId[];
  };
  /** Original BP action, paused before any modifiers have been recorded. */
  bpChange?: {
    action: Extract<EffectAction, { type: 'modifyBP' }>;
    targetIds: CardInstanceId[];
    /** Original locations, captured only when a BP action pauses. */
    targetLocations?: Record<CardInstanceId, { playerId: string; zone: string }>;
    nextIndex: number;
    sourceCardId: CardInstanceId;
    playerId: string;
    sourceAbilityId?: string;
    amount: number;
    lastCount: number;
  };
  continuation?: {
    actionType: 'sideline' | 'moveToZone' | 'modifyBP' | 'placeUnder';
    remainingTargetIds: CardInstanceId[];
    runningCount: number;
    /** Fixed action result retained when movement is only part of the action. */
    resultCount?: number;
    playerId: string;
    sourceCardId?: CardInstanceId;
    amount?: number;
    action?: EffectAction;
    /** All BP modifiers have been applied. Resume only live rule retirements. */
    bpRetirement?: {
      candidateIds: CardInstanceId[];
      countedTargetIds: CardInstanceId[];
      turnPlayerId?: string;
    };
  };
  bypassReplacementSourceIds?: CardInstanceId[];
  /** Resolve the pre-payment choice before spending any cost. */
  sidelineCost?: boolean;
  /** The original field decision stays pending until the controller chooses a destination. */
  lineOverflow?: {
    createdResolution: boolean;
    previousDecision?: ResolutionDecisionToken;
    incomingCardId: CardInstanceId;
  };
  /** A battle has already resolved; resume after the move decision without replaying it. */
  resume?: {
    kind: 'combatBattle';
    battleResult: 'win';
    attackerId: CardInstanceId;
    blockerId: CardInstanceId;
    playerId: string;
  };
}
