import { resolveCardDefinition, getStoredEnergyGeneration } from '../../selectors/cardDefinitionResolver';
import type { CardCondition } from '../../../types/rules/conditions';
import type { CardAbility } from '../../../types/actions/publicTypes';
import type { CardInstance } from '../../atoms/runtimeCard';
import type { CardColor } from '../../../types/card/properties';
import type { CardRestrictions } from '../../../types/rules/restrictions/schema';
import type { GameState } from '../../../types/gameState/state';
import type { AbilityAction } from './actionLike';
import { activeAttributeReadsForMemo, evaluateAttributeRead } from '../../attributes/evaluation';
import { getEffectiveActionValue } from './getEffectiveActionValue';
import { getEffectiveRestrictions } from './getEffectiveRestrictions';
import { getTurnPlayerId } from './getTurnPlayerId';
import {
  fieldEffectSources,
  getPassiveAbilities,
  liveEffectProvidersForAbility,
} from './liveEffectProviders';
import { getActiveCardNameResolutionIds } from './getEffectiveCardName';
import { matchesRestrictions } from './matchesRestrictions';
import { isResolvingVirtualZoneCount } from './virtualZoneCountBonus';

type FieldEnergyAction = Extract<
  AbilityAction,
  { type: 'gainEnergyGeneration' | 'generateEnergyFromFrontLine' }
>;

interface FieldEnergyAura {
  sourceCardId: string;
  restrictions: CardRestrictions | undefined;
  frontLinePermission: boolean;
  generation: number;
  color: CardColor | undefined;
}

export interface CardEnergyAuras {
  energyBonus: number;
  generatesFromFrontLine: boolean;
}

export function isLiveFieldEnergyAction(action: AbilityAction): action is FieldEnergyAction {
  return (
    (action.type === 'gainEnergyGeneration' || action.type === 'generateEnergyFromFrontLine') &&
    action.target === 'all' &&
    !action.duration
  );
}

type ProviderScope = { playerId: string; turnPlayerId?: string };
type FieldEnergyProvider = { source: CardInstance; ability: CardAbility; index: number };

const settlingAuras = new WeakMap<GameState, { playerId: string; auras: FieldEnergyAura[] }>();
const fieldZones = ['frontLine', 'energyLine'] as const;
const recursiveAuraCache = new WeakMap<GameState, Map<string, FieldEnergyAura[]>>();

export function getFieldEnergyAuras(G: GameState, playerId: string): FieldEnergyAura[] {
  const settling = settlingAuras.get(G);
  if (settling?.playerId === playerId) return settling.auras;

  const cache = recursiveAuraCache.get(G);
  if (cache) {
    return readRecursiveFieldEnergyAuras(G, playerId, cache);
  }

  recursiveAuraCache.set(G, new Map());
  try {
    return collectFieldEnergyAuras(G, playerId, true);
  } finally {
    recursiveAuraCache.delete(G);
  }
}

function readRecursiveFieldEnergyAuras(
  G: GameState,
  playerId: string,
  cache: Map<string, FieldEnergyAura[]>,
): FieldEnergyAura[] {
  const activeReads = activeAttributeReadsForMemo(G);
  if (!activeReads) return collectFieldEnergyAuras(G, playerId, false);

  // A recursive read excludes the same providers for every ordering of the
  // same active reads. Compute each exclusion set once within the field query.
  // Name and virtual-count recursion can also hide data from a nested read.
  const key = JSON.stringify([
    playerId,
    getActiveCardNameResolutionIds(G),
    isResolvingVirtualZoneCount(G),
    activeReads
      .map(({ attribute, cardId, scope }) => JSON.stringify([attribute, cardId, scope]))
      .sort(),
  ]);
  const cached = cache.get(key);
  if (cached) return cached;

  const auras = collectFieldEnergyAuras(G, playerId, false);
  cache.set(key, auras);
  return auras;
}

function collectFieldEnergyAuras(
  G: GameState,
  playerId: string,
  allowSettlement: boolean,
): FieldEnergyAura[] {
  const scope = { playerId, turnPlayerId: G.turnPlayerId ?? getTurnPlayerId(G) };
  const sources = Array.from(fieldEffectSources(G, playerId, fieldZones), (source) => ({
    source,
    abilities: getPassiveAbilities(source, G),
  }));
  const providers = sources.flatMap(({ source, abilities }) =>
    abilities.flatMap((ability, index) =>
      ability.actions?.some(isLiveFieldEnergyAction) ? [{ source, ability, index }] : [],
    ),
  );

  if (allowSettlement && canSettleMinimumGates(G, sources, providers)) {
    return settleMinimumGates(G, scope, providers);
  }
  return providers.flatMap((provider) => readProviderAuras(G, scope, provider));
}

function isMinimumColorGate(condition: CardCondition): boolean {
  return (
    condition.type === 'energyCheck' &&
    condition.targetField !== 'opponent' &&
    !!condition.color &&
    (condition.operator === '>=' || condition.operator === '>')
  );
}

function hasStableAuraConditions(ability: CardAbility): boolean {
  return (ability.conditions ?? []).every(
    (condition) =>
      isMinimumColorGate(condition) ||
      condition.type === 'isRaided' ||
      (condition.type === 'zoneCheck' &&
        condition.count === undefined &&
        condition.countReference === undefined),
  );
}

function isStableEnergyGrant(action: FieldEnergyAction): boolean {
  const stableRestrictionFields = ['zones', 'targetField', 'baseEnergyGenerationMax'];
  return (
    !action.conditions?.length &&
    !('conditionalRestrictions' in action) &&
    Object.keys(action.restrictions ?? {}).every((key) => stableRestrictionFields.includes(key)) &&
    (action.type !== 'gainEnergyGeneration' || (action.amount >= 0 && !action.dynamicCount))
  );
}

function canSettleMinimumGates(
  G: GameState,
  sources: readonly { source: CardInstance; abilities: readonly CardAbility[] }[],
  providers: readonly FieldEnergyProvider[],
): boolean {
  if (!providers.some(({ ability }) => ability.conditions?.some(isMinimumColorGate))) {
    return false;
  }

  // The fixed point needs stable base energy and grants that can only increase
  // it. Keep the scoped provider evaluation for state-dependent contributions.
  return (
    !G.fieldEffects.length &&
    sources.every(
      ({ source, abilities }) =>
        getStoredEnergyGeneration(source) + (source.tempEnergyGeneration ?? 0) >= 0 &&
        abilities.every((ability) =>
          (ability.actions ?? []).every(
            (action) =>
              (action.type !== 'gainEnergyGeneration' &&
                action.type !== 'generateEnergyFromFrontLine') ||
              isLiveFieldEnergyAction(action),
          ),
        ),
    ) &&
    providers.every(
      ({ ability }) =>
        ability.timing === 'continuous' &&
        hasStableAuraConditions(ability) &&
        ability.actions.filter(isLiveFieldEnergyAction).every(isStableEnergyGrant),
    )
  );
}

function settleMinimumGates(
  G: GameState,
  scope: ProviderScope,
  providers: readonly FieldEnergyProvider[],
): FieldEnergyAura[] {
  const auras: FieldEnergyAura[] = [];
  const pending = new Set(providers);
  const admitted = new Map<FieldEnergyProvider, FieldEnergyAura[]>();
  settlingAuras.set(G, { playerId: scope.playerId, auras });
  try {
    let added: boolean;
    do {
      added = false;
      pending.forEach((provider) => {
        const grants = readProviderAuras(G, scope, provider);
        if (!grants.length) return;
        pending.delete(provider);
        admitted.set(provider, grants);
        auras.push(...grants);
        added = true;
      });
    } while (added && pending.size > 0);
    return providers.flatMap((provider) => admitted.get(provider) ?? []);
  } finally {
    settlingAuras.delete(G);
  }
}

function readProviderAuras(
  G: GameState,
  scope: ProviderScope,
  { source, ability, index }: FieldEnergyProvider,
): FieldEnergyAura[] {
  // A nested energy check may use independent grants on the same source.
  const read = {
    attribute: 'energyGeneration' as const,
    cardId: source.gameCardId,
    scope: `field-aura-provider:${scope.playerId}:${index}`,
  };
  return evaluateAttributeRead(
    G,
    read,
    () => collectAbilityAuras(G, source, ability, scope),
    () => [],
  );
}

function collectAbilityAuras(
  G: GameState,
  source: CardInstance,
  ability: CardAbility,
  scope: ProviderScope,
): FieldEnergyAura[] {
  const auras: FieldEnergyAura[] = [];
  for (const { action, sourceCardId } of liveEffectProvidersForAbility(G, source, ability, scope, {
    route: 'crossCard',
    selectAction: isLiveFieldEnergyAction,
  })) {
    if (!isLiveFieldEnergyAction(action)) continue;
    auras.push({
      sourceCardId,
      restrictions: getEffectiveRestrictions(G, action, sourceCardId, scope.playerId),
      frontLinePermission: action.type === 'generateEnergyFromFrontLine',
      generation:
        action.type === 'gainEnergyGeneration'
          ? Number(
              getEffectiveActionValue(G, action, sourceCardId, scope.playerId) ?? action.amount,
            )
          : 0,
      color: action.type === 'gainEnergyGeneration' ? action.fieldGrantColor : undefined,
    });
  }
  return auras;
}

export function getCardEnergyAuras(
  G: GameState,
  card: CardInstance,
  playerId: string,
  auras: readonly FieldEnergyAura[],
  color?: CardColor,
): CardEnergyAuras {
  let energyBonus = 0;
  let generatesFromFrontLine = false;
  for (const aura of auras) {
    if (
      !matchesRestrictions(card, aura.restrictions, {
        G,
        playerId,
        cardOwnerId: playerId,
        sourceCardId: aura.sourceCardId,
        skipProtectionCheck: true,
      })
    )
      continue;
    generatesFromFrontLine ||= aura.frontLinePermission;
    if (!color || (aura.color ?? resolveCardDefinition(card).color) === color) energyBonus += aura.generation;
  }
  return { energyBonus, generatesFromFrontLine };
}
