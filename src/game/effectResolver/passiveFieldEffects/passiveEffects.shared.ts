import {
  AbilityTiming,
  CardAbility,
  CardCondition,
  CardInstance,
  CardRestrictions,
  FieldEffect,
  GameState,
} from '@core-types';
import { logger } from '@engine/utils';
import { findCardContainer } from '../queries/findCardContainer';
import { getAllAbilities, getGameCardId } from '../../selectors/cardRuntime';

import { getAttacker } from '../queries/getAttacker';

export type StatModifierEffect = Extract<FieldEffect, { type: 'statModifier' }>;
export type KeywordRemovalEffect = Extract<FieldEffect, { type: 'keywordRemoval' }>;
export type AbilitySuppressionFieldEffect = Extract<FieldEffect, { type: 'abilitySuppression' }>;
export type PassiveAction = CardAbility['actions'][number];

const FIELD_ZONES = new Set(['frontLine', 'energyLine']);
const UNSAFE_CONDITION_TYPES = new Set<CardCondition['type']>([
  'bpMin',
  'lastMovedCardMatch',
  'savedResultCardMatch',
  'triggeringCardMatch',
  'fieldComparison',
]);
const UNSAFE_RESTRICTION_KEYS = [
  'bpMin',
  'bpMax',
  'baseBpMin',
  'baseBpMax',
  'bpBelowBase',
  'dynamicBpMax',
  'statComparisons',
  'energyMin',
  'energyMax',
  'apMin',
  'apMax',
] as const satisfies readonly (keyof CardRestrictions)[];

export function getPassiveFieldEffectAbilities(
  sourceCard: CardInstance,
  G?: GameState,
): CardAbility[] {
  return getAllAbilities(sourceCard, G).filter(isPassiveFieldEffectAbility);
}

export function isPassiveFieldEffectAbility(ability: CardAbility): boolean {
  return (
    ability.timing === 'duringYourTurn' ||
    ability.timing === 'duringOpponentsTurn' ||
    ability.timing === 'continuous' ||
    ability.passive === true
  );
}

export function assertFieldEffectSafeConditions(conditions: CardCondition[]): void {
  for (const condition of conditions) {
    if (condition.type === 'anyOf') {
      assertFieldEffectSafeConditions(condition.conditions);
      continue;
    }
    if (UNSAFE_CONDITION_TYPES.has(condition.type)) {
      throw new Error(`Unsupported stat-dependent field effect condition: ${condition.type}`);
    }
    assertFieldEffectSafeRestrictions(
      'restrictions' in condition ? condition.restrictions : undefined,
    );
    assertFieldEffectSafeRestrictions(
      'causeRestriction' in condition ? condition.causeRestriction : undefined,
    );
  }
}

export function assertFieldEffectSafeRestrictions(restrictions?: CardRestrictions): void {
  if (!restrictions) return;
  if (UNSAFE_RESTRICTION_KEYS.some((key) => restrictions[key] !== undefined)) {
    throw new Error('Unsupported stat-dependent field effect restriction.');
  }
  for (const option of restrictions.anyOf ?? []) assertFieldEffectSafeRestrictions(option);
}

export function getValidSourceCard(
  G: GameState,
  effect: StatModifierEffect | KeywordRemovalEffect | AbilitySuppressionFieldEffect,
): CardInstance | null {
  const sourceContainer = findCardContainer(G, effect.sourceCardId);
  if (
    !sourceContainer ||
    sourceContainer.playerId !== effect.playerId ||
    !FIELD_ZONES.has(sourceContainer.zone)
  ) {
    return null;
  }
  const sourceCard = sourceContainer.container.find(
    (card) => getGameCardId(card) === effect.sourceCardId,
  );
  if (!sourceCard) {
    logger.debug(
      `[FIELD-EFFECT] Stale statModifier source ${effect.sourceCardId} did not resolve.`,
    );
    return null;
  }
  return sourceCard;
}

export function sourceHasActiveAbility(
  sourceCard: CardInstance,
  sourceAbilityId: string,
  sourceTiming: AbilityTiming,
  G?: GameState,
): boolean {
  return getAllAbilities(sourceCard, G).some(
    (ability) => ability.id === sourceAbilityId && ability.timing === sourceTiming,
  );
}

export function isTimingActive(
  timing: AbilityTiming,
  ownerId: string,
  turnPlayerId?: string,
): boolean {
  if (timing === 'duringYourTurn') return !!turnPlayerId && turnPlayerId === ownerId;
  if (timing === 'duringOpponentsTurn') return !!turnPlayerId && turnPlayerId !== ownerId;
  return true;
}

export function getBattleOpponentOfSource(G: GameState, sourceCardId: string): CardInstance | null {
  const attacker = getCurrentAttacker(G);
  const blocker = getCurrentBattleBlocker(G);
  if (attacker && getGameCardId(attacker) === sourceCardId) return blocker;
  if (blocker && getGameCardId(blocker) === sourceCardId) return attacker;
  return null;
}

export function getCurrentAttacker(G: GameState): CardInstance | null {
  return getAttacker(G);
}

export function getCurrentBattleBlocker(G: GameState): CardInstance | null {
  if (G.combatState?.blockerCardId) return findCardByIdInGame(G, G.combatState.blockerCardId);
  const defenderField = G.combatState?.targetedPlayer
    ? findFrontLine(G, G.combatState.targetedPlayer)
    : null;
  if (!defenderField) return null;
  const index = G.combatState.snipeTargetIndex ?? G.combatState.blockerIndex;
  return index === null || index === undefined ? null : (defenderField[index] ?? null);
}

export function findFrontLine(G: GameState, playerId: string): (CardInstance | null)[] | null {
  if (G.playerId === playerId) return G.playerField.frontLine;
  if (G.playerTwoId === playerId) return G.playerTwoField.frontLine;
  return null;
}

export function findCardByIdInGame(G: GameState, cardId: string): CardInstance | null {
  const container = findCardContainer(G, cardId);
  return (
    container?.container.find(
      (card): card is CardInstance => !!card && getGameCardId(card) === cardId,
    ) ?? null
  );
}

export function buildBroadTargetRestrictions(action: {
  target?: string;
  restrictions?: CardRestrictions;
}): CardRestrictions {
  const restrictions: CardRestrictions = { ...(action.restrictions ?? {}) };
  if (action.target !== 'all') {
    restrictions.targetField = restrictions.targetField ?? 'opponent';
  }
  if (action.target === 'opponentFrontLine') {
    restrictions.zones = restrictions.zones ?? ['frontLine'];
  }
  if (action.target === 'opponentEnergyLine') {
    restrictions.zones = restrictions.zones ?? ['energyLine'];
  }
  return restrictions;
}
