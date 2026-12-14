import type { FieldEffect, GameState } from '@core-types';
import { releaseFrontLineReadyLinks } from '../automaticReady';
import { removePassiveFieldEffectsForSource } from '../passiveFieldEffects/sync';

function removeRestrictedTarget(effect: FieldEffect, cardId: string): FieldEffect[] {
  if (!('targetRestrictions' in effect) || !effect.targetRestrictions?.cardId) return [effect];
  const { cardId: restriction } = effect.targetRestrictions;
  const ids = Array.isArray(restriction) ? restriction : [restriction];
  if (!ids.includes(cardId)) return [effect];
  const remaining = ids.filter((id) => id !== cardId);
  return remaining.length
    ? [{ ...effect, targetRestrictions: { ...effect.targetRestrictions, cardId: remaining } }]
    : [];
}

function removeCombatTarget(effect: FieldEffect, cardId: string): FieldEffect[] {
  if (effect.type === 'forceBlockPair') {
    return effect.attackerCardId === cardId || effect.blockerCardId === cardId ? [] : [effect];
  }
  if (effect.type === 'snipeTargetRestriction' && effect.attackerCardIds.includes(cardId)) {
    const attackerCardIds = effect.attackerCardIds.filter((id) => id !== cardId);
    return attackerCardIds.length ? [{ ...effect, attackerCardIds }] : [];
  }
  return removeRestrictedTarget(effect, cardId);
}

/** Tucking ends the card's applied field effects and its field passives. */
export function clearRaidTargetFieldEffects(G: GameState, cardId: string): void {
  releaseFrontLineReadyLinks(G, cardId);
  removePassiveFieldEffectsForSource(G, cardId);
  G.fieldEffects = G.fieldEffects.flatMap((effect): FieldEffect[] => {
    if (effect.type === 'resolvedCardAttribute' && effect.duration === 'permanent') return [effect];
    if ('targetCardId' in effect && effect.targetCardId === cardId) return [];
    if ('targetCardIds' in effect && effect.targetCardIds?.includes(cardId)) {
      const targetCardIds = effect.targetCardIds.filter((id) => id !== cardId);
      return targetCardIds.length ? [{ ...effect, targetCardIds }] : [];
    }
    return removeCombatTarget(effect, cardId);
  });
}
