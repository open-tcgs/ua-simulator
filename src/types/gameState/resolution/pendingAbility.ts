import type { TriggerContext } from '../../../game/effectResolver/types';
import type { AbilityCost, CardAbility, CardInstanceId } from '@core-types';
import type { ZoneChangeCause } from '../../primitives';
import type { ReplacementProvenance, TriggerSubstitutionDecision } from './resolutionDecision';

export interface PendingAbility {
  ability: CardAbility;
  sourceCardId: CardInstanceId;
  playerId: string;
  costPaid?: boolean;
  preambleChecked?: boolean;
  /** An intrinsic Impact entry displayed only in the combat ordering prompt. */
  isImpactOrderEntry?: true;
  context?: TriggerContext;
  /** Present on the first queued ability in a simultaneous play ordering group. */
  playTriggerOrderSize?: number;
  /** Outstanding trigger group inherited when produced during a member's resolution. */
  simultaneousResolutionId?: string;
  defaultDestinationZone?: string;
  defaultDestinationCause?: ZoneChangeCause;
  originalCost?: AbilityCost;
  /** One-use grant quoted for this activation until payment and preamble succeed. */
  activationWaiverId?: string;
  /** Declared at trigger-substitution construction and copied to the active prompt. */
  triggerSubstitutionDecision?: TriggerSubstitutionDecision;
  /** Set after a declared replacement branch is selected. */
  replacementProvenance?: ReplacementProvenance;
  /**
   * Present only for a combat life-trigger group. Its preamble conditions were
   * captured at reveal time; Raid prevalidation runs when the group is chosen.
   */
  lifeTriggerWindow?: {
    batchId: string;
    snapshotPreamble: true;
    deferPreValidation: true;
  };
  /** Hosts whose under-cards were kept through a cost departure for a later detach. */
  deferredStackSplits?: CardInstanceId[];
  /** One-shot choice of a full ability captured from an exact departed Raid base. */
  departedBaseAbilityChoices?: {
    baseCardId: CardInstanceId;
    candidates: CardAbility[];
  };
}
