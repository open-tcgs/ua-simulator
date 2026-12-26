import { getPrintedAbilities } from '../../selectors/cardDefinitionResolver';
import type { CardAbility, CardInstance, Field, FieldZone, GameState } from '@core-types';
import { getAllAbilities, isCardAbilitiesSuppressed } from '../../selectors/cardRuntime';
import { PASSIVE_SCAN_ZONES } from '../logic/zoneScanConfig';
import type { AbilityAction } from './actionLike';
import { conditionsMet } from './conditions';
import { getPlayerField } from './getPlayerField';
import {
  isAbilitySuppressed,
  isPassiveAbilitySuppressed,
  isSuppressedByLiveField,
} from './isAbilitySuppressed';
import type { TriggerContext } from '../types';

type ProviderScope = Pick<TriggerContext, 'playerId' | 'turnPlayerId'>;

interface ProviderSelection {
  route: 'self' | 'crossCard' | 'cardOnly' | 'intrinsic' | 'liveField';
  additionalTiming?: 'activateMain';
  continuousOrPassive?: boolean;
  printedOnly?: boolean;
  conditionBasis?: 'state' | 'declaration';
  conditionContext?: TriggerContext;
  selectAbility?: (ability: CardAbility) => boolean;
  selectAction?: (action: AbilityAction) => boolean;
  allowsOperation?: (action: AbilityAction) => boolean;
}

export function getPassiveAbilities(card: CardInstance, G?: GameState): CardAbility[] {
  return getAllAbilities(card, G).filter(
    (ability) =>
      ability.timing === 'duringYourTurn' ||
      ability.timing === 'duringOpponentsTurn' ||
      ability.timing === 'continuous' ||
      ability.passive,
  );
}

export function isTimingActive(
  ability: CardAbility,
  ownerId: string,
  turnPlayerId?: string,
): boolean {
  if (ability.timing === 'duringYourTurn') return !!turnPlayerId && turnPlayerId === ownerId;
  if (ability.timing === 'duringOpponentsTurn') return !!turnPlayerId && turnPlayerId !== ownerId;
  return ability.timing === 'continuous' || !!ability.passive;
}

export function* fieldEffectSources(
  G: GameState,
  playerId: string,
  zones: readonly FieldZone[] = PASSIVE_SCAN_ZONES,
): Iterable<CardInstance> {
  const field = getPlayerField(G, playerId);
  if (field) yield* fieldEffectCards(field, zones);
}

export function* fieldEffectCards(
  field: Field,
  zones: readonly FieldZone[] = PASSIVE_SCAN_ZONES,
): Iterable<CardInstance> {
  for (const zone of zones) {
    const cards = field[zone];
    if (!Array.isArray(cards)) continue;
    for (const card of cards as (CardInstance | null)[]) {
      if (card) yield card;
    }
  }
}

type FieldDeclarationKind = 'suppressAbilities' | 'removeKeyword' | 'gainKeyword' | 'modifyBP';

function isFieldDeclaration(action: AbilityAction, type: FieldDeclarationKind) {
  return action.type === type && (action.type !== 'modifyBP' || action.target === 'all');
}

function abilityDeclaresFieldEffect(ability: CardAbility, type: FieldDeclarationKind) {
  return ability.actions?.some((action) => isFieldDeclaration(action, type)) ?? false;
}

function fieldDeclarationGrantRecipients(G: GameState, type: FieldDeclarationKind) {
  let grantedSources: Set<string> | undefined;
  for (const effect of G.fieldEffects ?? []) {
    if (
      effect.type === 'resolvedAbilityGrant' &&
      abilityDeclaresFieldEffect(effect.ability, type)
    ) {
      (grantedSources ??= new Set()).add(effect.targetCardId);
    }
  }
  return grantedSources;
}

function fieldSourceDeclares(
  source: CardInstance,
  type: FieldDeclarationKind,
  grantedSources: ReadonlySet<string> | undefined,
) {
  const declares = (ability: CardAbility) => abilityDeclaresFieldEffect(ability, type);
  return (
    grantedSources?.has(source.gameCardId) === true ||
    getPrintedAbilities(source).some(declares) ||
    source.tempAbilities?.some(declares) === true
  );
}

function* sourceFieldEffectDeclarations(
  G: GameState,
  source: CardInstance,
  playerId: string,
  type: FieldDeclarationKind,
) {
  for (const ability of getPassiveAbilities(source, G)) {
    for (const action of ability.actions ?? []) {
      if (isFieldDeclaration(action, type)) yield { source, playerId, ability, action };
    }
  }
}

/** Declarations whose domain checks source conditions after matching the recipient. */
export function* liveFieldEffectDeclarations(
  G: GameState,
  type: FieldDeclarationKind,
): Generator<{
  source: CardInstance;
  playerId: string;
  ability: CardAbility;
  action: AbilityAction;
}> {
  const grantedSources = fieldDeclarationGrantRecipients(G, type);
  for (const playerId of [G.playerId, G.playerTwoId]) {
    if (!playerId) continue;
    for (const source of fieldEffectSources(G, playerId, ['frontLine', 'energyLine'])) {
      if (!fieldSourceDeclares(source, type, grantedSources)) continue;
      yield* sourceFieldEffectDeclarations(G, source, playerId, type);
    }
  }
}

function isProviderSuppressed(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  route: ProviderSelection['route'],
) {
  if (route === 'intrinsic') return false;
  if (route === 'crossCard') return isPassiveAbilitySuppressed(G, card, ability);
  if (route === 'liveField') return isSuppressedByLiveField(G, card, ability);
  return isAbilitySuppressed(card, ability, G, route === 'cardOnly' ? 'card' : 'all');
}

function abilityIsEligible(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  scope: ProviderScope,
  selection: ProviderSelection,
): boolean {
  const { route, selectAbility, selectAction } = selection;
  if (selectAbility && !selectAbility(ability)) return false;
  if (selectAction && !ability.actions?.some(selectAction)) return false;
  if (isProviderSuppressed(G, card, ability, route)) return false;
  if (!providerTimingIsActive(ability, scope, selection)) return false;
  return providerConditionsMet(G, card, ability, scope, selection);
}

function providerTimingIsActive(
  ability: CardAbility,
  { playerId, turnPlayerId }: ProviderScope,
  { additionalTiming, continuousOrPassive }: ProviderSelection,
): boolean {
  if (continuousOrPassive) {
    return ability.timing === 'continuous' || !!ability.passive;
  }
  return ability.timing === additionalTiming || isTimingActive(ability, playerId, turnPlayerId);
}

function providerConditionsMet(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  scope: ProviderScope,
  { conditionBasis, conditionContext = scope }: ProviderSelection,
): boolean {
  if (conditionBasis === 'declaration') return true;
  return conditionsMet(
    G,
    ability,
    card.gameCardId,
    scope.playerId,
    conditionBasis === 'state' ? undefined : conditionContext,
  );
}

/** Discover eligible source abilities for both typed metadata and action payloads. */
export function* liveEffectAbilities(
  G: GameState,
  card: CardInstance,
  scope: ProviderScope,
  selection: ProviderSelection,
): Generator<CardAbility> {
  const intrinsic = selection.route === 'intrinsic';
  if (!intrinsic && isCardAbilitiesSuppressed(card, G)) return;
  const abilities =
    intrinsic || selection.printedOnly
      ? getPrintedAbilities(card)
      : selection.additionalTiming
        ? getAllAbilities(card, G)
        : getPassiveAbilities(card, G);
  for (const ability of abilities) {
    if (abilityIsEligible(G, card, ability, scope, selection)) yield ability;
  }
}

export function hasLiveEffectAbility(...args: Parameters<typeof liveEffectAbilities>): boolean {
  return !liveEffectAbilities(...args).next().done;
}

function* eligibleAbilityActions(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  scope: ProviderScope,
  selection: ProviderSelection,
) {
  const { selectAction, allowsOperation } = selection;
  for (const action of ability.actions) {
    if (selectAction && !selectAction(action)) continue;
    if (allowsOperation && !allowsOperation(action)) continue;
    if (!conditionsMet(G, action, card.gameCardId, scope.playerId, scope)) continue;
    yield { sourceCardId: card.gameCardId, sourceAbilityId: ability.id, action };
  }
}

/** Check one already-discovered ability, for callers that scope the evaluation of each provider. */
export function* liveEffectProvidersForAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  scope: ProviderScope,
  selection: ProviderSelection,
): Generator<{ sourceCardId: string; sourceAbilityId: string; action: AbilityAction }> {
  if (selection.route !== 'intrinsic' && isCardAbilitiesSuppressed(card, G)) return;
  if (!abilityIsEligible(G, card, ability, scope, selection)) return;
  yield* eligibleAbilityActions(G, card, ability, scope, selection);
}

/** Discover eligible actions in authored order. The consumer owns the payload's meaning. */
export function* liveEffectProviders(
  G: GameState,
  card: CardInstance,
  scope: ProviderScope,
  selection: ProviderSelection,
): Generator<{ sourceCardId: string; sourceAbilityId: string; action: AbilityAction }> {
  for (const ability of liveEffectAbilities(G, card, scope, selection)) {
    yield* eligibleAbilityActions(G, card, ability, scope, selection);
  }
}
