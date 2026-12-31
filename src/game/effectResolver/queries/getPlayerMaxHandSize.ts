import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { GameState } from '@core-types';
import { fieldEffectSources } from './liveEffectProviders';

export const DEFAULT_MAX_HAND_SIZE = 8;

export function getPlayerMaxHandSize(G: GameState, playerId: string): number {
  let limit = DEFAULT_MAX_HAND_SIZE;
  for (const zone of ['frontLine', 'energyLine'] as const) {
    for (const card of fieldEffectSources(G, playerId, [zone])) {
      // Rule modifiers are printed card properties and are independent of ability suppression.
      const modifier = resolveCardDefinition(card).ruleModifiers?.maxHandSize;
      if (modifier?.activeZones.includes(zone)) limit = Math.max(limit, modifier.value);
    }
  }
  return limit;
}
