import type { CardInstanceId } from '../../card';
import type { PendingAbility } from './pendingAbility';

/**
 * One source card's life-trigger abilities. The abilities are stored in their
 * printed order and become pending only when this group is selected.
 */
export interface LifeTriggerGroup {
  id: string;
  sourceCardId: CardInstanceId;
  playerId: string;
  abilities: PendingAbility[];
}

/**
 * A durable, stack-ready combat life-trigger window. The first experiment
 * creates one window per damage packet; an array keeps future nested damage
 * windows from requiring a state-model migration.
 */
export interface LifeTriggerWindow {
  id: string;
  damagedPlayerId: string;
  unresolvedGroups: LifeTriggerGroup[];
  currentGroupId?: string;
}
