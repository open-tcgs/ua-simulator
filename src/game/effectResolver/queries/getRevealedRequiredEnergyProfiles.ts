import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardInstance, GameState } from '@core-types';
import type { RequiredEnergyProfile } from '../../../types/card/requiredEnergyProfile';
import { getPassiveAbilities } from './evaluatePassiveEffects';
import { conditionsMet } from './conditions';
import { getPlayerField } from './getPlayerField';
import { getTurnPlayerId } from './getTurnPlayerId';
import { isAbilitySuppressed } from './isAbilitySuppressed';

/** Snapshot additive printed references at the reveal boundary, not play costs. */
export function getRevealedRequiredEnergyProfiles(
  G: GameState,
  card: CardInstance,
  sourceZone: string,
  ownerId: string,
  sourcePlayerId: string,
): RequiredEnergyProfile[] {
  const profiles: RequiredEnergyProfile[] = [
    { requiredEnergy: resolveCardDefinition(card).requiredEnergy, color: resolveCardDefinition(card).color },
  ];
  if (sourceZone !== 'hand' || ownerId !== sourcePlayerId) return profiles;
  // Reveal extraction temporarily removes the card. Evaluate passive conditions
  // against a read-only view of its captured origin, before any response runs.
  const ownerField = getPlayerField(G, ownerId);
  const fieldKey = ownerId === G.playerId ? 'playerField' : 'playerTwoField';
  const originView: GameState = {
    ...G,
    [fieldKey]: {
      ...ownerField,
      hand: [...ownerField.hand.filter((c) => c.gameCardId !== card.gameCardId), card],
    },
  };
  for (const ability of getPassiveAbilities(card, originView)) {
    if (
      ability.revealedRequiredEnergy &&
      !isAbilitySuppressed(card, ability, originView) &&
      conditionsMet(originView, ability, card.gameCardId, ownerId, {
        playerId: ownerId,
        turnPlayerId: getTurnPlayerId(G),
      })
    ) {
      profiles.push(...ability.revealedRequiredEnergy.profiles);
    }
  }
  return profiles;
}
