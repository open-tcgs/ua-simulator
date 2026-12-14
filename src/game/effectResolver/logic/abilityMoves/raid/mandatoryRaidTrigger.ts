import { GameState, PendingAbility } from '@core-types';
import { getLegalRaidTargetIds } from './orchestrateRaidTarget';

export function isMandatoryRaidTrigger(pending?: PendingAbility): boolean {
  return (
    pending?.ability.timing === 'onTrigger' &&
    pending.ability.triggerType === 'raid' &&
    pending.ability.raidPolicy === 'mandatoryIfAble'
  );
}

/**
 * Uses the same live target/admission predicate as Raid execution. Life
 * triggers intentionally do not pay normal-play AP/energy costs here; the
 * Raid trigger's existing admission still enforces prerequisites, matching,
 * restrictions, and destination capacity.
 */
export function hasMandatoryRaidCompletion(G: GameState): boolean {
  const pending = G.pendingAbilities[0];
  const active = G.activeResolution;
  if (!isMandatoryRaidTrigger(pending) || !active) return false;
  if (active.phase === 'AWAITING_OPTIONAL_CONFIRM' && pending?.ability.confirmOptionalBeforeActions)
    return false;
  const action = active.ability?.actions[active.actionIndex ?? 0];
  if (action?.type !== 'raid') return false;
  return getLegalRaidTargetIds(G, pending.playerId).length > 0;
}
