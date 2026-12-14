import type { CardAbility } from '../../../types/actions/publicTypes';
import type { GameState } from '../../../types/gameState/state';
import { findCardContainer } from './findCardContainer';
import { fieldEffectSources, liveEffectAbilities } from './liveEffectProviders';
import { getTurnPlayerId } from './getTurnPlayerId';

import type { DamageReplacementProvider } from '../../../types/gameState/resolution/pendingDamagePacket';

/** Deterministic controller-owned providers for one incoming damage packet. */
export function getDamageReplacementProviders(
  G: GameState,
  recipientPlayerId: string,
  packetCount: number,
): DamageReplacementProvider[] {
  if (packetCount < 2) return [];
  const playerId = recipientPlayerId;
  const turnPlayerId = getTurnPlayerId(G);
  const providers: DamageReplacementProvider[] = [];
  for (const card of fieldEffectSources(G, playerId, ['frontLine'])) {
    const abilities = liveEffectAbilities(
      G,
      card,
      { playerId, turnPlayerId },
      {
        route: 'self',
        selectAbility: (ability) => {
          if (!ability.damageReplacement) return false;
          const location = findCardContainer(G, card.gameCardId);
          return (
            location?.playerId === playerId &&
            location.zone === 'frontLine' &&
            isDamageReplacementUsageAvailable(G, ability, playerId)
          );
        },
      },
    );
    for (const ability of abilities) {
      providers.push({ sourceCardId: card.gameCardId, abilityId: ability.id, ability });
    }
  }
  return providers;
}

function isDamageReplacementUsageAvailable(
  G: GameState,
  ability: CardAbility,
  playerId: string,
): boolean {
  if (ability.oncePerTurn && G.turnHistory.usedAbilities.includes(ability.id)) return false;
  return (
    !ability.namedOPT ||
    !G.turnHistory.usedNamedAbilities.includes(`${playerId}:${ability.namedOPT}`)
  );
}
