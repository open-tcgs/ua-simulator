import type { AbilityTiming } from '../../abilities';

export interface EndTurnPostResolutionAction {
  type: 'endTurn';
  playerId: string;
  status:
    | 'resolvingAttackPhaseEnd'
    | 'pending'
    | 'resolvingOnEndTurnPhaseStart'
    | 'resolvingOnTurnEnd'
    | 'resolvingReadyChoices';
  /** The phase boundary being drained before this end-turn continuation. */
  attackPhaseEndTiming?: Extract<AbilityTiming, 'onCombatPhaseEnd' | 'onAttackEnd'>;
  /** End-of-turn maintenance already ran; only the mandatory hand-limit selection remains. */
  handLimitPending?: boolean;
  /** End-phase optional-ready choices, in deterministic field order. */
  resolvingReadyChoices?: {
    cardIds: string[];
    cursor: number;
    activeCardId?: string;
    decision?: 'ready' | 'keep';
  };
  /** Ordinary end maintenance has already run, excluding deferred ready cards. */
  readyMaintenanceComplete?: boolean;
}

/** A combat-end trigger window that must drain before the normal end stage resumes. */
export interface AttackPhaseEndPostResolutionAction {
  type: 'attackPhaseEnd';
  playerId: string;
  attackPhaseEndTiming: Extract<AbilityTiming, 'onCombatPhaseEnd' | 'onAttackEnd'>;
}

/** Main-phase trigger work that must finish before the attack phase opens. */
export interface MainPhaseEndPostResolutionAction {
  type: 'mainPhaseEnd';
  playerId: string;
  status?: 'pendingAttackPhaseStart' | 'resolvingAttackPhaseStart';
  next?:
    | {
        type: 'attack';
        cardId: string;
        zone: 'frontLine' | 'energyLine';
        attackType: 'life' | 'snipe';
      }
    | {
        type: 'endTurn';
        timing: Extract<AbilityTiming, 'onCombatPhaseEnd' | 'onAttackEnd'>;
        activation?: { sourceCardId: string; specificAbilityId: string };
      };
}

export type MainEntryAction =
  | { type: 'play'; cardId: string; line: 'frontLine' | 'energyLine' }
  | {
      type: 'raid';
      handCardId: string;
      targetCardId: string;
      targetZone: 'frontLine' | 'energyLine';
    }
  | { type: 'activateMain'; cardId: string; abilityId?: string }
  | { type: 'endMain'; next?: MainPhaseEndPostResolutionAction['next'] };

/** Main-entry trigger work that must finish before ordinary main actions open. */
export interface MainPhaseStartPostResolutionAction {
  type: 'mainPhaseStart';
  playerId: string;
  status: 'pending' | 'resolving';
  next?: MainEntryAction;
}

export type PostResolutionAction =
  | EndTurnPostResolutionAction
  | AttackPhaseEndPostResolutionAction
  | MainPhaseEndPostResolutionAction
  | MainPhaseStartPostResolutionAction
  | { type: 'openDrawWindow'; playerId: string }
  | { type: 'startReady'; playerId: string; legacyReplay?: true };
