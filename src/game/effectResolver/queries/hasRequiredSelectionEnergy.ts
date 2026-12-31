import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { EffectAction, GameState } from '@core-types';
import { findCardById } from './findCardById';
import { getSelectedHandToSidelineProfile } from './handToSidelineEnergy';

export function hasRequiredSelectionEnergy(
  G: GameState,
  action: EffectAction | undefined,
  targets: string[],
  playerId = '',
): boolean {
  if (action?.type !== 'moveToZone') return true;
  const minimum = action.restrictions?.selectionRequiredEnergyMin;
  if (minimum === undefined) return true;
  if (new Set(targets).size !== targets.length) return false;

  let total = 0;
  for (const targetId of targets) {
    const card = findCardById(G, targetId);
    if (!card) return false;
    total += getSelectedRequiredEnergy(G, card, playerId);
  }
  return total >= minimum;
}

function getSelectedRequiredEnergy(
  G: GameState,
  card: NonNullable<ReturnType<typeof findCardById>>,
  playerId: string,
): number {
  return (
    getSelectedHandToSidelineProfile(G, card.gameCardId, playerId)?.requiredEnergy ??
    resolveCardDefinition(card).requiredEnergy
  );
}
