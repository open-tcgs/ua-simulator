import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import { matchesAffinity } from '@engine/utils';

/** Only called after a field play commits, before passives and When Played triggers. */
export function applyPlayEntryState(G: GameState, card: CardInstance, playerId: string): void {
  // Multiple "next" grants refer to the same placement, even when it enters active anyway.
  for (let i = G.fieldEffects.length - 1; i >= 0; i--) {
    const effect = G.fieldEffects[i];
    if (
      effect.type !== 'playEntryState' ||
      effect.playerId !== playerId ||
      !matchesAffinity(resolveCardDefinition(card).affinities, effect.affinity)
    )
      continue;
    card.restForDuration = 0;
    if (effect.uses === 1) G.fieldEffects.splice(i, 1);
  }
}
