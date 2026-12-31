import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { GameState, MoveToZoneAction, SwitchStateAction } from '@core-types';
import { findCardContainer } from './findCardContainer';
import { findCardById } from './findCardById';
import { getPower } from './getPower';
import { getValidTargetsForAction } from './getValidTargetsForAction';
import { isProtectedFromAction } from './isProtectedFromAction';

/** Recheck constrained groups before any selected card is changed. */
export function hasRequiredSelectionStatSum(
  G: GameState,
  action: MoveToZoneAction | SwitchStateAction,
  targets: readonly string[],
  playerId: string,
  sourceCardId: string,
): boolean {
  const minimum = action.restrictions?.selectionStatSumMin;
  if (!minimum) return true;
  if (new Set(targets).size !== targets.length) return false;

  const validTargets = getValidTargetsForAction(G, action, playerId, sourceCardId);
  let total = 0;
  for (const id of targets) {
    const value = getEligibleSelectionStat(G, action, id, playerId, validTargets, minimum.stat);
    if (value === undefined) return false;
    total += value;
  }
  return total >= minimum.value;
}

/** An upper bound from all eligible cards, before the player selects a subset. */
export function canReachSelectionStatSum(
  G: GameState,
  action: MoveToZoneAction | SwitchStateAction,
  validTargets: string[],
  playerId: string,
): boolean {
  const minimum = action.restrictions?.selectionStatSumMin;
  if (!minimum) return true;
  const total = validTargets.reduce((sum, id) => {
    const value = getEligibleSelectionStat(G, action, id, playerId, validTargets, minimum.stat);
    return sum + Math.max(value ?? 0, 0);
  }, 0);
  return total >= minimum.value;
}

function getEligibleSelectionStat(
  G: GameState,
  action: MoveToZoneAction | SwitchStateAction,
  id: string,
  playerId: string,
  validTargets: string[],
  stat: 'currentBp' | 'printedRequiredEnergy',
): number | undefined {
  const card = findCardById(G, id);
  const container = findCardContainer(G, id);
  if (!card || !container || !validTargets.includes(id)) return undefined;
  if (action.type === 'switchState' && !canRestSelection(G, action, card, playerId))
    return undefined;
  return stat === 'currentBp' ? getPower(card, G, container.playerId) : resolveCardDefinition(card).requiredEnergy;
}

function canRestSelection(
  G: GameState,
  action: SwitchStateAction,
  card: NonNullable<ReturnType<typeof findCardById>>,
  playerId: string,
): boolean {
  return (
    action.state === 'resting' &&
    card.restForDuration === 0 &&
    !isProtectedFromAction(G, card, 'switchState', playerId)
  );
}
