import { CardInstance, FieldEffect, GameState } from '@core-types';
import { getGameCardId } from '../../selectors/cardRuntime';
import { buildKeywordRemovalEffect, isDerivedKeywordRemovalEffect } from './keywordRemoval';
import {
  buildAbilitySuppressionEffect,
  isDerivedSuppressionDescriptor,
} from './abilitySuppression';
import { getPassiveFieldEffectAbilities } from './passiveEffects.shared';
import { findCardById } from '../queries/findCardById';

function isPassiveEffectFromSource(
  effect: FieldEffect,
  sourceCardId: string,
  passiveAbilityIds: ReadonlySet<string>,
): boolean {
  if (effect.sourceCardId !== sourceCardId) return false;
  if (effect.type === 'abilitySuppression') {
    // Resolved turn effects have no passive source timing and survive this cleanup.
    return effect.targetMode !== 'card' && effect.sourceTiming !== undefined;
  }
  if (effect.type === 'statModifier') return true;
  if (effect.type !== 'keywordRemoval' || effect.targetMode === 'snapshot') return false;
  return hasPassiveKeywordRemovalSource(effect, passiveAbilityIds);
}

function hasPassiveKeywordRemovalSource(
  effect: Extract<FieldEffect, { type: 'keywordRemoval' }>,
  passiveAbilityIds: ReadonlySet<string>,
): boolean {
  // Resolved broad removals have a turn duration and come from a non-passive ability.
  return (
    effect.duration !== 'turn' ||
    effect.sourceTiming === 'continuous' ||
    effect.sourceTiming === 'duringYourTurn' ||
    effect.sourceTiming === 'duringOpponentsTurn' ||
    (effect.sourceAbilityId !== undefined && passiveAbilityIds.has(effect.sourceAbilityId))
  );
}

/** Register timed passive restrictions and remove any obsolete descriptors from this source. */
export function syncPassiveStatModifierFieldEffects(
  G: GameState,
  sourceCard: CardInstance,
  playerId: string,
): void {
  const sourceCardId = getGameCardId(sourceCard);
  const abilities = getPassiveFieldEffectAbilities(sourceCard, G);
  const passiveAbilityIds = new Set(abilities.map((ability) => ability.id));
  const existingEffects = G.fieldEffects.filter(
    (effect) => !isPassiveEffectFromSource(effect, sourceCardId, passiveAbilityIds),
  );
  const nextEffects: FieldEffect[] = [];
  for (const ability of abilities) {
    for (const action of ability.actions) {
      const keywordRemoval = buildKeywordRemovalEffect(sourceCard, ability, action, playerId);
      const abilitySuppression = buildAbilitySuppressionEffect(
        sourceCard,
        ability,
        action,
        playerId,
      );
      if (keywordRemoval && !isDerivedKeywordRemovalEffect(keywordRemoval)) {
        nextEffects.push(keywordRemoval);
      }
      if (abilitySuppression && !isDerivedSuppressionDescriptor(abilitySuppression))
        nextEffects.push(abilitySuppression);
    }
  }
  if (nextEffects.length || existingEffects.length !== G.fieldEffects.length) {
    G.fieldEffects = [...existingEffects, ...nextEffects];
  }
}

export function removePassiveFieldEffectsForSource(G: GameState, sourceCardId: string): void {
  const source = findCardById(G, sourceCardId);
  const passiveAbilityIds = new Set(
    source && getPassiveFieldEffectAbilities(source, G).map((ability) => ability.id),
  );
  G.fieldEffects = G.fieldEffects.filter(
    (effect) => !isPassiveEffectFromSource(effect, sourceCardId, passiveAbilityIds),
  );
}

export function syncAllPassiveFieldEffects(G: GameState): void {
  const fields = [
    { field: G.playerField, playerId: G.playerId },
    { field: G.playerTwoField, playerId: G.playerTwoId },
  ];
  for (const { field, playerId } of fields) {
    if (!playerId) continue;
    for (const card of [...field.frontLine, ...field.energyLine]) {
      if (card) syncPassiveStatModifierFieldEffects(G, card, playerId);
    }
  }
}
