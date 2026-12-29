import type { CardDefinition } from '../../types/card/publicTypes';
import {
  findPrintedAbilityById,
  getPrintedAbilities,
  resolveCardDefinition,
} from './cardDefinitionResolver';
import type { CardAbility, GameState } from '@core-types';
import type { ResolvedAbilityGrant } from '../../types/gameState/fieldEffects/resolvedAbilityGrant';
import type { AbilitySuppressionEffect } from '../../types/card/suppression';
import type { CardInstance } from '../atoms/runtimeCard';

export function getGameCardId(card: CardInstance): string {
  return card.gameCardId;
}

export function getRestForDuration(card: CardInstance): number {
  return card.restForDuration ?? 0;
}

export function isResting(card: CardInstance): boolean {
  return getRestForDuration(card) > 0;
}

export function getTemporaryBp(card: CardInstance): number {
  return card.tempBP ?? 0;
}

export function getPrintedPowerWithTemporaryBp(card: CardInstance): number {
  return (resolveCardDefinition(card).power ?? 0) + getTemporaryBp(card);
}

export function getCardSuppressionEffects(
  card: CardInstance,
  G?: GameState,
): readonly AbilitySuppressionEffect[] {
  const legacy = card.suppressionEffects ?? [];
  let resolved: AbilitySuppressionEffect[] | undefined;
  for (const effect of G?.fieldEffects ?? []) {
    if (
      effect.type === 'abilitySuppression' &&
      effect.targetMode === 'card' &&
      effect.targetCardId === card.gameCardId
    ) {
      (resolved ??= [...legacy]).push(effect);
    }
  }
  return resolved ?? legacy;
}

export function isCardAbilitiesSuppressed(card: CardInstance, G?: GameState): boolean {
  return (
    !!card.abilitiesSuppressed ||
    getCardSuppressionEffects(card, G).some(
      (effect) => effect.scope !== 'base' && !effect.suppressedTimings,
    )
  );
}

export function hasBlanketSuppressionMarker(card: CardInstance, G?: GameState): boolean {
  return (
    !!card.abilitiesSuppressed ||
    getCardSuppressionEffects(card, G).some(
      (effect) => 'legacyMarker' in effect && !!effect.legacyMarker && !effect.suppressedTimings,
    )
  );
}

export function getSuppressedTimings(card: CardInstance) {
  return card.suppressedTimings ?? [];
}

export function isCardBaseSuppressed(card: CardInstance, G?: GameState): boolean {
  return getCardSuppressionEffects(card, G).some(
    (effect) => effect.scope === 'base' && !effect.suppressedTimings,
  );
}

export function getKeywordValue(
  card: CardInstance,
  keyword: keyof NonNullable<CardDefinition['keywords']>,
): number {
  return resolveCardDefinition(card).keywords?.[keyword]?.value ?? 0;
}

export function getTempKeywordValue(
  card: CardInstance,
  keyword: keyof NonNullable<CardInstance['tempKeywords']>,
): number {
  return card.tempKeywords?.[keyword]?.value ?? 0;
}

export function getMergedKeywordValue(
  card: CardInstance,
  keyword: keyof NonNullable<CardDefinition['keywords']>,
): number {
  return (
    getKeywordValue(card, keyword) +
    getTempKeywordValue(card, keyword as keyof NonNullable<CardInstance['tempKeywords']>)
  );
}

export function getPreferredKeywordValue(
  card: CardInstance,
  keyword: keyof NonNullable<CardDefinition['keywords']>,
) {
  return (
    card.tempKeywords?.[keyword]?.value ?? resolveCardDefinition(card).keywords?.[keyword]?.value
  );
}

export function projectGrantedAbility(effect: ResolvedAbilityGrant): CardAbility {
  return effect.duration === undefined
    ? effect.ability
    : { ...effect.ability, duration: effect.duration };
}

export function getGrantedAbilities(card: CardInstance, G?: GameState): readonly CardAbility[] {
  const legacy = card.tempAbilities ?? [];
  let resolved: CardAbility[] | undefined;
  for (const effect of G?.fieldEffects ?? []) {
    if (effect.type === 'resolvedAbilityGrant' && effect.targetCardId === card.gameCardId) {
      (resolved ??= [...legacy]).push(projectGrantedAbility(effect));
    }
  }
  return resolved ?? legacy;
}

export function getAllAbilities(card: CardInstance, G?: GameState): CardAbility[] {
  return [...getPrintedAbilities(card), ...getGrantedAbilities(card, G)];
}

/** Resolve stored instance IDs in the same order as getAllAbilities. */
export function findCardAbilityById(
  card: CardInstance | null | undefined,
  abilityId: string | undefined,
  G?: GameState,
): CardAbility | undefined {
  if (!card) return undefined;
  return (
    findPrintedAbilityById(card, abilityId) ??
    getGrantedAbilities(card, G).find((ability) => ability.id === abilityId)
  );
}

/** Resolve the captured attachment tree, even after the live stack was split. */
export function findPreviousRaidBase(
  cards: readonly CardInstance[],
  baseId: string,
): CardInstance | undefined {
  for (const card of cards) {
    if (card.gameCardId === baseId) return card;
    const nested = findPreviousRaidBase(card.cardsUnder ?? [], baseId);
    if (nested) return nested;
  }
  return undefined;
}
