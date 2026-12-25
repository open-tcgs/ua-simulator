import { findPrintedAbilityById } from '../../selectors/cardDefinitionResolver';
import { CardAbility, CardInstance, AbilityTiming, GameState } from '@core-types';
import {
  getCardSuppressionEffects,
  getSuppressedTimings,
  isCardAbilitiesSuppressed,
} from '../../selectors/cardRuntime';
import { isSuppressedByFieldEffects } from '../passiveFieldEffects/abilitySuppression';
import { findCardContainer } from './findCardContainer';

const FIELD_ZONES = new Set(['frontLine', 'energyLine']);

export function isSuppressionSourceOnField(G: GameState, sourceCardId: string): boolean {
  if (!sourceCardId) return false;
  const source = findCardContainer(G, sourceCardId);
  return source !== null && FIELD_ZONES.has(source.zone);
}

type SuppressionBasis = 'all' | 'card' | 'snapshot';

function suppressionStates(G: GameState | undefined, basis: SuppressionBasis) {
  return {
    cardState: basis === 'snapshot' ? undefined : G,
    fieldState: basis === 'card' ? undefined : G,
  };
}

/**
 * Checks if an ability with a specific timing is suppressed on a card.
 * Centralized logic for both blanket suppression and timing-specific suppression.
 */
export function isAbilitySuppressed(
  card: CardInstance,
  abilityOrTiming: CardAbility | AbilityTiming,
  G?: GameState,
  basis: SuppressionBasis = 'all',
): boolean {
  const ability = typeof abilityOrTiming === 'object' ? abilityOrTiming : undefined;
  const timing = typeof abilityOrTiming === 'object' ? abilityOrTiming.timing : abilityOrTiming;
  const isBaseAbility = isPrintedAbility(card, ability);
  // The legacy flag always meant all abilities, including abilities gained
  // later. Scope-aware effects are handled below, where a base effect only
  // applies to an ability printed on this card.
  const { cardState, fieldState } = suppressionStates(G, basis);
  if (isCardAbilitiesSuppressed(card, cardState)) return true;
  if (getSuppressedTimings(card).includes(timing)) return true;
  if (
    getCardSuppressionEffects(card, cardState).some((effect) =>
      suppressionEffectApplies(effect, isBaseAbility, timing, fieldState),
    )
  ) {
    return true;
  }
  if (fieldState && isSuppressedByFieldEffects(fieldState, card, timing, isBaseAbility)) {
    return true;
  }
  return false;
}

export function isPassiveAbilitySuppressed(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
): boolean {
  return isAbilitySuppressed(card, ability, G, 'card') || isSuppressedByLiveField(G, card, ability);
}

export function isSuppressedByLiveField(
  G: GameState,
  card: CardInstance,
  abilityOrTiming: CardAbility | AbilityTiming,
): boolean {
  const ability = typeof abilityOrTiming === 'object' ? abilityOrTiming : undefined;
  const timing = typeof abilityOrTiming === 'object' ? abilityOrTiming.timing : abilityOrTiming;
  if (timing !== 'duringYourTurn') return false;

  // Passive readers must skip passive suppression sources to avoid evaluating
  // a source while deciding whether its own effect applies.
  return isSuppressedByFieldEffects(
    G,
    card,
    'duringYourTurn',
    isPrintedAbility(card, ability),
    undefined,
    'liveField',
  );
}

export function isLiveFieldSourceSuppressed(
  G: GameState,
  effect: { sourceTiming?: AbilityTiming; sourceAbilityId?: string; sourceCardId: string },
): boolean {
  if (effect.sourceTiming !== 'duringYourTurn') return false;
  const source = findCardContainer(G, effect.sourceCardId)?.container.find(
    (card) => card?.gameCardId === effect.sourceCardId,
  );
  if (!source) return false;
  const ability = findPrintedAbilityById(source, effect.sourceAbilityId);
  return isSuppressedByLiveField(G, source, ability ?? effect.sourceTiming);
}

function isPrintedAbility(card: CardInstance, ability?: CardAbility): boolean {
  return !!ability && findPrintedAbilityById(card, ability.id) !== undefined;
}

function suppressionEffectApplies(
  effect: NonNullable<CardInstance['suppressionEffects']>[number],
  isBaseAbility: boolean,
  timing: AbilityTiming,
  G?: GameState,
): boolean {
  if (effect.scope === 'base' && !isBaseAbility) return false;
  if (effect.suppressedTimings && !effect.suppressedTimings.includes(timing)) return false;
  if (effect.duration === 'whileSourceOnField' && effect.sourceCardId && G) {
    return isSuppressionSourceOnField(G, effect.sourceCardId);
  }
  return true;
}
