import type { CardInstanceId, CardInstanceList } from '../card';
import type { Phase, Stage } from '../primitives';
import type { GameTurnPhase } from '../primitives/concepts';
import type { Field } from './field';
import type {
  ActiveResolution,
  CombatState,
  FieldEffect,
  LifeTriggerWindow,
  PendingAbility,
  PendingGameEnd,
  PendingPlayCard,
  PendingPrePlayEvent,
  PostResolutionAction,
  PreGame,
  PublicReveal,
  TurnHistory,
} from '.';

export interface GameState {
  // ... existing fields ...
  privateLookRemainders?: CardInstanceId[];
  /** Identities privately selected into hand by a deck-owner window. */
  privateDeckWindowHandCardIds?: CardInstanceId[];
  playerField: Field;
  playerTwoField: Field;
  turn: number;
  phase: Phase;
  stage?: Stage;
  /** Rules phase independent of temporary input stages; absent in older matches. */
  turnPhase?: GameTurnPhase;
  nextStage?: Stage;
  fieldEffects: FieldEffect[];
  setupComplete: boolean;
  p0Ready?: boolean;
  p1Ready?: boolean;

  // Pre-Game Setup
  preGame?: PreGame;
  p1DeckSubmitted?: boolean;
  p2DeckSubmitted?: boolean;

  playerId?: string;
  // ... rest of fields
  playerTwoId?: string;
  /** Authoritative player whose turn is currently being resolved. */
  turnPlayerId?: string;
  combatState: CombatState;
  targetLife?: boolean;
  targetUnit?: boolean;
  pendingAbilities: PendingAbility[];
  triggerBuffer: PendingAbility[];
  triggerBufferPlayerId: string | null;
  /** Buffered triggers waiting behind the current play group's ordering prompt. */
  suspendedTriggerBuffer?: { triggers: PendingAbility[]; playerId: string | null };
  lifeTriggerWindows: LifeTriggerWindow[];
  lifeTriggerWindowSequence: number;
  turnHistory: TurnHistory;
  activeResolution?: ActiveResolution;
  pendingRaidCardId?: CardInstanceId;
  pendingPlayCard?: PendingPlayCard;
  pendingPrePlayEvent?: PendingPrePlayEvent;
  postResolutionAction?: PostResolutionAction;
  pendingGameEnd?: PendingGameEnd;
  lastPublicReveal?: PublicReveal;
  publicReveals: PublicReveal[];
  publicRevealBatchSequence?: number;
  /** Monotonic shared cue used to synchronize table-flip presentation. */
  tableFlipToken?: number;
  isResolving?: boolean;
  resolution: CardInstanceList;
}
