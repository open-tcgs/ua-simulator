import { GameState, INVALID_MOVE } from '@core-types';
import { findCardContainer } from '../../../queries';
import { moveCard } from '../../../mutators/moveCard';
import { hasMandatoryRaidCompletion } from './mandatoryRaidTrigger';
import { isActiveRaidBaseSelection } from './raidDecision';

function isRaidTriggerAbility(
  ability: GameState['pendingAbilities'][number]['ability'] | undefined,
): boolean {
  return ability?.timing === 'onTrigger' && ability.triggerType === 'raid';
}

function isOwnedResolution(
  pending: GameState['pendingAbilities'][number],
  active: NonNullable<GameState['activeResolution']>,
  playerId: string,
): boolean {
  return pending.playerId === playerId && active.playerId === playerId;
}

/** Read-only predicate shared by UI/action enumeration and the mutating move. */
export function canDeclineRaidTrigger(G: GameState, playerId: string): boolean {
  const pending = G.pendingAbilities[0];
  const active = G.activeResolution;
  if (!pending || !active) return false;
  if (!isOwnedResolution(pending, active, playerId)) return false;
  if (pending.sourceCardId !== active.sourceCardId) return false;
  if (!isRaidTriggerAbility(pending.ability) || !isRaidTriggerAbility(active.ability)) return false;
  if (!isActiveRaidBaseSelection(G) || hasMandatoryRaidCompletion(G)) return false;

  const source = findCardContainer(G, pending.sourceCardId);
  return !!source && ['life', 'deck', 'revealed', 'resolution'].includes(source.zone);
}

export function declineRaidTrigger(
  G: GameState,
  playerId: string,
): { declined: true } | typeof INVALID_MOVE {
  const pending = G.pendingAbilities[0];
  if (!pending || !canDeclineRaidTrigger(G, playerId)) return INVALID_MOVE;

  G.pendingAbilities.shift();
  moveCard(G, pending.sourceCardId, 'sidelined');
  G.activeResolution = undefined;
  return { declined: true };
}
