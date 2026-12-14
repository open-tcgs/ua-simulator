import type { ActiveResolution } from './activeResolution';
import type { CardAbility } from '../../actions/publicTypes';
import type { CardInstanceId } from '../../card/publicTypes';
import type { TriggerContext } from '../../../game/effectResolver/types';
import type { Choice } from './choice';
import type { ResolutionPhase } from './resolutionPhase';

export type DamagePacketKind = 'direct' | 'combatLife' | 'impact';

export type DamagePacketCaller =
  | {
      kind: 'ability';
      sourceCardId: CardInstanceId;
      playerId: string;
      initialCount: number;
      context?: TriggerContext;
    }
  | {
      kind: 'combatLife' | 'impact';
      attackerId: CardInstanceId | null;
      triggerPlayerId: string;
      targetIndices: number[];
    };

export interface DamageReplacementProvider {
  sourceCardId: CardInstanceId;
  abilityId: string;
  ability?: CardAbility;
}

export interface PendingDamagePacket {
  packetId: string;
  kind: DamagePacketKind;
  recipientPlayerId: string;
  originalCount: number;
  currentCount: number;
  providerIndex: number;
  providers: DamageReplacementProvider[];
  reservedProvider?: DamageReplacementProvider;
  caller: DamagePacketCaller;
  status: 'offered' | 'ready';
  hadActiveResolution: boolean;
  originalActive?: {
    phase?: ResolutionPhase;
    playerId?: string;
    choices?: Choice[];
    selectedChoiceId?: string;
    selectedChoiceIds?: string[];
    choiceSelectionMode?: ActiveResolution['choiceSelectionMode'];
    choiceSelectionLimit?: number;
  };
}
