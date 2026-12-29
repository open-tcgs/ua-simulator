import type { ActionZones } from '../../primitives/concepts';
import type { ZoneChangeCause } from '../../primitives/zoneChangeCause';
import type { DelayedTriggerFieldEffect } from '../fieldEffects/delayedTrigger';
import type { RevealedCardReference } from '../../gameEvent/reveal';
import type { TriggerContext } from '../../../game/effectResolver/types';
import type { CardAbility, CardInstanceId, CardInstanceList, EffectAction } from '@core-types';
import type { CardVisibility } from '../../card';
import type { DeckWindowState } from '../../actions/deckWindow';
import type { LineMoveOutcome } from '../../actions/lineMove';
import type { Choices } from './choice';
import type { PendingMoveReplacement } from './pendingMoveReplacement';
import type {
  ReplacementProvenance,
  ResolutionDecisionToken,
  TriggerSubstitutionDecision,
} from './resolutionDecision';
import type { ResolutionPhase } from './resolutionPhase';
import type { TargetingTax } from './targetingTax';
import type { SavedBpReference, PendingBpReferenceDecision } from './bpReference';
import type { RequiredEnergyProfile } from '../../card/requiredEnergyProfile';
import type { PendingHandToSidelineEnergyDecision } from './handToSidelineEnergy';
import type { PendingDamagePacket } from './pendingDamagePacket';
/** An interrupted action whose final advance is owned by pending placement. */
export interface PlacementOwner {
  actionIndex: number;
  actionType: EffectAction['type'] | undefined;
  /** Ordered selection on the executed copy, absent from the authored action. */
  chosenTargets?: CardInstanceId[];
  abilityId?: string;
  sourceCardId: CardInstanceId;
  resolverPlayerId: string;
}

/** Only a partially processed movement needs a cursor beyond the action fingerprint. */
export interface SuspendedMovement extends PlacementOwner {
  remainingTargetIds: CardInstanceId[];
  runningCount: number;
  /** Fixed action result retained when movement is only part of the action. */
  resultCount?: number;
  targetZone: ActionZones;
  /** Concrete authored destination for the card currently awaiting placement. */
  requestedDestination: ActionZones;
  moveSourceCardId: CardInstanceId;
  moveLocation?: 'top' | 'bottom';
  faceUpTopCard: boolean;
  triggerZoneChangeCause?: ZoneChangeCause;
}

export type CompletedActionResult =
  | { kind: 'play'; entries: { cardId: CardInstanceId; fromZone?: string; raid: boolean }[] }
  | { kind: 'sideline'; entries: { cardId: CardInstanceId }[] };

export interface ActiveResolution {
  phase?: ResolutionPhase;
  actionIndex?: number; // cursor into ability.actions
  // New Ability System
  ability?: CardAbility;
  sourceCardId?: CardInstanceId;
  playerId?: string;
  targets?: CardInstanceId[];
  /** Targets recorded as abilityTargetChosen during this resolution only. */
  abilityChoices?: { id: string; targets: CardInstanceId[] };
  /** Self-referencing observers waiting for this invocation's first confirmed target. */
  pendingChoiceObservers?: DelayedTriggerFieldEffect[];
  targetHistory?: CardInstanceId[][];
  selectedTargets?: CardInstanceId[];
  paidTaxCardIds?: CardInstanceId[];
  pendingActions?: EffectAction[];
  validTargets?: CardInstanceId[]; // Store card IDs instead of full Card objects
  lastActionResultCount?: number;
  correlationId?: string;

  // Choice system
  choices?: Choices;
  selectedChoiceId?: string;
  selectedChoiceIds?: string[];
  choiceSelectionMode?:
    | 'chooseTwo'
    | 'awaitingChoiceConversion'
    | 'choiceConversionAccepted'
    | 'choiceConversionDeclined';
  choiceSelectionLimit?: number;
  pendingChoiceConversionEffectId?: string;
  preChoiceActionsComplete?: boolean;
  executingPreChoiceActions?: boolean;
  revealedCards?: CardInstanceList;
  isPayingCost?: boolean;
  costTargetGroupIndex?: number;
  costTargetGroupLabel?: string;
  unpaidTaxes?: TargetingTax[];
  /** A Snipe awaiting payment has no pending ability or committed combat target. */
  snipeTaxTargetId?: CardInstanceId;
  remainingCardsPosition?: 'top' | 'bottom';
  context?: TriggerContext;
  nestedCount?: number;
  lastMovedCardId?: CardInstanceId;
  /** Server-only departure context for an explicit activation after a field-to-hand return. */
  lastReturnedCardDeparture?: { movementIndex: number; context: TriggerContext };
  lastRevealedCardReference?: RevealedCardReference;
  /** Public hand reveals that can qualify a later bottom placement in this resolution. */
  publicHandReveals?: Record<
    string,
    {
      batchId: number;
      ownerId: string;
      sourceCardId: string;
      sourcePlayerId: string;
      nextHistoryIndex: number;
    }
  >;
  lastMovedCardSourceZone?: string;
  lastMovedCardSourceVisibility?: CardVisibility;
  lastMovedCardCurrentBp?: number;
  lastMovedCardCurrentRequiredEnergy?: number;
  savedActionResults?: Record<string, CardInstanceId[]>;
  completedActionResults?: Record<string, CompletedActionResult>;
  savedActionResultBps?: Record<string, Record<CardInstanceId, number>>;
  consumedSavedActionResults?: Record<string, CardInstanceId[]>;
  savedScalarResults?: Record<string, number>;
  savedAffinityResults?: Record<string, string>;
  savedBpReferences?: Record<string, SavedBpReference>;
  pendingBpReferenceDecision?: PendingBpReferenceDecision;
  /** BP range uses retained until the interrupted target action finishes. */
  pendingBpRangeUse?: { actionIndex: number; playerId: string; effectIds: string[] };
  /** Per-instance contextual profile choices for the current hand payment. */
  handToSidelineEnergyProfiles?: Record<CardInstanceId, RequiredEnergyProfile>;
  pendingHandToSidelineEnergyDecision?: PendingHandToSidelineEnergyDecision;
  targetGroups?: Record<string, CardInstanceId[]>;
  drawChoice?: {
    actionIndex: number;
    sourceCardId?: CardInstanceId;
    abilityId?: string;
    resolverPlayerId: string;
    sourceControllerId: string;
    decisionOwnerId: string;
    targetPlayerId: string;
    min: number;
    max: number;
    label?: string;
  };
  scalarChoice?: {
    resultKey: string;
    min?: number;
    max?: number;
    options?: number[];
    affinityOptions?: Array<{ key: string; label: string }>;
  };
  validApIndices?: number[];
  selectedApIndices?: number[];
  placeUnderTargetSourceIds?: CardInstanceId[];
  placeUnderTargetDestinationId?: CardInstanceId;
  lineMoveOutcomes?: LineMoveOutcome[];
  allowSplit?: boolean;
  // Deck-window runtime is the explicit source of truth for new top-deck actions.
  // Later slices must not reconstruct these results from revealedCards,
  // remainingCardsPosition, allowSplit, validTargets, or destinationZone heuristics.
  deckWindows?: Record<string, DeckWindowState>;
  activeDeckWindowId?: string;
  suspendedPlacement?: PlacementOwner | SuspendedMovement;
  pendingMoveReplacement?: PendingMoveReplacement;
  sidelineCostChoices?: { cardId: string; accepted: boolean; baseId?: string }[];
  pendingDamagePacket?: PendingDamagePacket;
  /** Durable, revision-bound token for the currently interactive resolution step. */
  resolutionDecision?: ResolutionDecisionToken;
  /** Rule-neutral equivalence metadata for a trigger-substitution decision. */
  triggerSubstitutionDecision?: TriggerSubstitutionDecision;
  /** Selected trigger-substitution branch carried through its follow-up work. */
  replacementProvenance?: ReplacementProvenance;
  turnPlayerId?: string;
  /** Hosts whose under-cards were kept through a cost departure for a later detach. */
  deferredStackSplits?: CardInstanceId[];
}
