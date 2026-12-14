import type { CardAbility, CardInstance, EffectAction, GameState } from '@core-types';
import { getEffectiveRequiredEnergy } from '../../../queries/getEffectiveRequiredEnergy';
import { getMinimumRaidRequiredEnergy } from '../../../queries/getMinimumRaidRequiredEnergy';
import { getPlayerField } from '../../../queries/getPlayerField';
import { hasMatchingRequiredEnergy } from '../../../queries/hasMatchingRequiredEnergy';

export function isLifeRaidAbility(ability: CardAbility | undefined): boolean {
  return ability?.timing === 'onTrigger' && ability.triggerType === 'raid';
}

export function isAwaitingLifeRaidUse(G: GameState): boolean {
  const active = G.activeResolution;
  return active?.phase === 'AWAITING_OPTIONAL_CONFIRM' && isLifeRaidAbility(active.ability);
}

/** Older persisted target prompts may not have a phase, but carry their targets. */
function isRaidTargetPhase(phase: NonNullable<GameState['activeResolution']>['phase']): boolean {
  return phase === undefined || phase === 'ITERATING_ACTIONS';
}

type RaidAction = Extract<EffectAction, { type: 'raid' }>;

function isRaidChoice(action: EffectAction | undefined): action is RaidAction {
  return action?.type === 'raid' && action.target === 'choice';
}

function getActiveRaidTargetAction(G: GameState): RaidAction | undefined {
  const active = G.activeResolution;
  if (G.stage !== 'pickAbilityTarget' || !active?.validTargets || active.isPayingCost) return;
  if (!isRaidTargetPhase(active.phase)) return;
  const action = active.ability?.actions[active.actionIndex ?? 0];
  return isRaidChoice(action) ? action : undefined;
}

/** Authored effects can also open a Raid target prompt, with their own restrictions. */
export function isActiveRaidTargetSelection(G: GameState): boolean {
  return getActiveRaidTargetAction(G) !== undefined;
}

export function isActiveRaidBaseSelection(G: GameState): boolean {
  const action = getActiveRaidTargetAction(G);
  if (!action) return false;
  return (
    action.restrictions?.matchesRaidSource === true &&
    (action.restrictions.zones?.includes('frontLine') === true ||
      action.restrictions.zones?.includes('energyLine') === true)
  );
}

/** Preview energy across matching bases; a selected base is validated separately. */
export function hasLifeRaidEnergy(G: GameState, card: CardInstance, playerId: string): boolean {
  const required = getMinimumRaidRequiredEnergy(G, card, playerId);
  return hasMatchingRequiredEnergy(G, getPlayerField(G, playerId), playerId, card, required);
}

export function passesActiveLifeRaidEnergy(
  G: GameState,
  card: CardInstance,
  playerId: string,
  targetId: string,
): boolean {
  if (G.pendingPlayCard?.isRaid || !isLifeRaidAbility(G.activeResolution?.ability)) return true;
  const required = getEffectiveRequiredEnergy(G, card, playerId, undefined, 'raid', targetId);
  return hasMatchingRequiredEnergy(G, getPlayerField(G, playerId), playerId, card, required);
}
