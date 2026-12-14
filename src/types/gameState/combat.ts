import type { CardInstanceId } from '../card';
import type { BattlePower } from '../gameEvent/battleResolved';
import type { FieldZone } from './field';
import type { PendingAbility } from './resolution/pendingAbility';

export type CombatResolutionPhase =
  | 'ATTACK_DECLARATION'
  | 'RESOLVING_COMBAT_BEGIN_TRIGGERS'
  | 'RESOLVING_ATTACK_TRIGGERS'
  | 'LIFE_TARGETING' // Moved before block
  | 'UNBLOCKED_LIFE_TARGETING'
  | 'SNIPE_TARGETING' // Exclusive with LIFE_TARGETING
  | 'BLOCK_DECLARATION'
  | 'RESOLVING_BLOCK_TRIGGERS'
  | 'RESOLVING_ATTACK_BLOCKED_TRIGGERS'
  | 'RESOLVING_ATTACK_UNBLOCKED_TRIGGERS'
  | 'BATTLE_RESOLUTION' // Unit vs Unit combat
  | 'RESOLVING_ATTACK_WIN_TRIGGERS'
  | 'RESOLVING_BLOCK_WIN_TRIGGERS'
  | 'IMPACT_LIFE_TARGETING'
  | 'DAMAGE_RESOLUTION' // Unblocked Life Damage
  | 'RESOLVING_LIFE_TRIGGERS'
  | 'RESOLVING_END_TRIGGERS'
  | 'COMBAT_END';

export interface CombatState {
  phase?: CombatResolutionPhase;
  attackerIndex: number | null;
  attackerId: CardInstanceId | null;
  attackerZone?: FieldZone;
  attackerCardId?: CardInstanceId;
  attackDamagePrevented?: boolean;
  attackType?: 'life' | 'snipe';
  blockerIndex: number | null;
  targetedLife: number[];
  lifeToTarget: number;
  targetedPlayer: string;
  snipeTargetIndex: number | null;
  forceBlockActive?: boolean;
  cantBeBlockedBpLessEqual?: number;
  cantBeBlockedBpGreaterEqual?: number;
  cantBeBlockedEnergyGreaterEqual?: number;
  validTargetIds?: CardInstanceId[];
  battleResult?: 'win' | 'loss' | 'notBlocked';
  battlePower?: BattlePower;
  snipeTargetCardId?: CardInstanceId;
  blockerCardId?: CardInstanceId;
  /** Defender that committed a stay-in-place effect for this battle. */
  battleLossStayCardId?: CardInstanceId;
  blockerHadNullifyImpact?: boolean;
  /** Older in-progress combats may have captured temporary Nullify Impact only. */
  blockerHadTemporaryNullifyImpact?: boolean;
  lifeDamagePacketCount?: number;
  lifeDamageDeferred?: boolean;
  lifeTargetingAfterUnblocked?: boolean;
  /** Effective Impact earned by the attacker when it won the battle. */
  impactAtBattleWin?: number;
  impactDamagePacketCount?: number;
  impactFollowUp?:
    | { phase: 'beforeImpact'; ordered: PendingAbility[]; buffered: PendingAbility[] }
    | { phase: 'afterImpact' };
  error?: string;
}
