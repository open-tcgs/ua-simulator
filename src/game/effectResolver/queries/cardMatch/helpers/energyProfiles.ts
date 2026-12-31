import { resolveCardDefinition } from '../../../../selectors/cardDefinitionResolver';
import { CardInstance, CardRestrictions, GameState } from '@core-types';
import { getGameCardId } from '../../../../selectors/cardRuntime';
import { findCardContainer } from '../../findCardContainer';
import { getEffectiveRequiredEnergy } from '../../getEffectiveRequiredEnergy';
// eslint-disable-next-line no-restricted-imports -- Import the owning Zod type without a forbidden type re-export.
import type { RequiredEnergyProfile } from '../../../../../types/card/requiredEnergyProfile';
import { getEffectiveCardColors } from '../../getEffectiveCardColors';

export function hasRequiredEnergyRestriction(r: CardRestrictions): boolean {
  return r.energyMax !== undefined || r.energyMin !== undefined;
}

export function hasEffectiveEnergyRestriction(r: CardRestrictions): boolean {
  return (
    r.effectiveRequiredEnergyMin !== undefined ||
    r.effectiveRequiredEnergyMax !== undefined ||
    r.effectiveRequiredEnergyMaxDynamic !== undefined
  );
}

// A restriction is evaluated by the effect's player, but the target's
// controller supplies its energy modifiers. Detached previews use the caller.
export function currentRequirement(
  card: CardInstance,
  G?: GameState,
  playerId?: string,
  effectiveEnergy?: number,
): number {
  if (effectiveEnergy !== undefined) return effectiveEnergy;
  if (!G || !playerId) return resolveCardDefinition(card).requiredEnergy;
  const container = findCardContainer(G, getGameCardId(card));
  const onField = container?.zone === 'frontLine' || container?.zone === 'energyLine';
  return getEffectiveRequiredEnergy(
    G,
    card,
    container?.playerId ?? playerId,
    undefined,
    onField ? 'field' : 'play',
  );
}

export function getActiveRequiredEnergyProfiles(
  card: CardInstance,
  G?: GameState,
  playerId?: string,
  effectiveEnergy?: number,
): RequiredEnergyProfile[] {
  const currentRequiredEnergy = currentRequirement(card, G, playerId, effectiveEnergy);
  const profiles: RequiredEnergyProfile[] = getEffectiveCardColors(card).map((color) => ({
    requiredEnergy: currentRequiredEnergy,
    color,
  }));

  for (const alternate of resolveCardDefinition(card).alternateRequiredEnergy ?? []) {
    if (
      alternate.zones === 'all' ||
      (alternate.zones.includes('deck') && G && isCardInDeckRequirementZone(G, card))
    ) {
      profiles.push({
        requiredEnergy: alternate.requiredEnergy,
        color: alternate.color,
      });
    }
  }

  return profiles;
}

export function isCardInDeckRequirementZone(G: GameState, card: CardInstance): boolean {
  const cardId = getGameCardId(card);
  const container = findCardContainer(G, cardId);
  if (container?.zone === 'deck') {
    return true;
  }

  return Object.values(G.activeResolution?.deckWindows ?? {}).some(
    (window) =>
      window.sourceZone === 'deck' &&
      window.cards.some((windowCard) => getGameCardId(windowCard) === cardId),
  );
}

export function profileMatchesEnergyRestrictions(
  profile: RequiredEnergyProfile,
  r: CardRestrictions,
): boolean {
  if (r.energyMax !== undefined && profile.requiredEnergy > r.energyMax) {
    return false;
  }
  if (r.energyMin !== undefined && profile.requiredEnergy < r.energyMin) {
    return false;
  }
  return true;
}

export function profileMatchesColorRestrictions(
  profile: RequiredEnergyProfile,
  r: CardRestrictions,
): boolean {
  if (!r.color) return true;
  return Array.isArray(r.color) ? r.color.includes(profile.color) : profile.color === r.color;
}

export function anyRequiredEnergyProfileMatches(
  card: CardInstance,
  r: CardRestrictions,
  G?: GameState,
  playerId?: string,
  effectiveEnergy?: number,
): boolean {
  return getActiveRequiredEnergyProfiles(card, G, playerId, effectiveEnergy).some(
    (profile) =>
      profileMatchesEnergyRestrictions(profile, r) && profileMatchesColorRestrictions(profile, r),
  );
}
