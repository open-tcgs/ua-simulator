import { resolveCardDefinition } from '../../../selectors/cardDefinitionResolver';
import { getAllAbilities } from '../../../selectors/cardRuntime';
import { createOnTriggerAbility } from '../../../abilities';
import { hasMatchingRequiredEnergy } from '../../queries/hasMatchingRequiredEnergy';
import { getMinimumRaidRequiredEnergy } from '../../queries/getMinimumRaidRequiredEnergy';
import {
  AbilityTiming,
  AbilityCost,
  CardAbility,
  CardInstance,
  CardRestrictions,
  EffectAction,
  GameState,
  GrantCostReplacementAction,
  TriggerSubstitution,
  TriggerSubstitutionEquivalenceGroup,
  TriggerType,
} from '@core-types';
import {
  conditionsMet,
  getPlayerField,
  getValidTargetsForAction,
  matchesRestrictions,
} from '../../queries';
import { isNamedAbilityUsed } from '../../queries/isNamedAbilityUsed';
import { isAbilitySuppressed } from '../../queries/isAbilitySuppressed';
import { liveEffectProviders } from '../../queries/liveEffectProviders';
import { quoteActivationWaiver } from '../../queries/activationWaiver';
import { getOperationFieldEffects } from '../../operationFieldEffects';
import { resolvedFieldEffects } from '../../resolvedFieldEffects';

export const CHOICE_CONTINUE_TRIGGER = 'continue-trigger';
export const CHOICE_SUBSTITUTE_TRIGGER = 'substitute-trigger';
export const CHOICE_CHAINED_SUBSTITUTE = 'chained-substitute';
export const CHOICE_PAY_ORIGINAL_COST = 'pay-original-cost';
export const CHOICE_PAY_REPLACEMENT_COST = 'pay-replacement-cost';
export const CHOICE_USE_ORIGINAL_TARGET = 'use-original-target';
export const CHOICE_USE_REPLACEMENT_TARGET = 'use-replacement-target';

interface AbilityReplacementResult {
  ability: CardAbility;
  requiresQueue: boolean;
  originalCost?: AbilityCost;
  activationWaiverId?: string;
  triggerSubstitutionEquivalenceGroups?: TriggerSubstitutionEquivalenceGroup[];
}

interface GeneratedReplacementChoice {
  id: string;
  description: string;
  actions: EffectAction[];
  cost?: AbilityCost;
  conditions?: CardAbility['conditions'];
  choicePlayer?: 'self' | 'opponent';
  namedOPTsToMark?: string[];
}

function getActiveTurnPlayerId(G: GameState, fallbackPlayerId: string): string {
  return G.combatState?.attackerId ?? G.activeResolution?.playerId ?? fallbackPlayerId;
}

interface SubstitutionProvider {
  card: CardInstance;
  substitution: TriggerSubstitution;
  restrictions?: CardRestrictions;
  namedOPT?: string;
  sourceKey?: string;
}

type ReplacementFieldEffect = Extract<
  GameState['fieldEffects'][number],
  { type: 'replacementEffect' }
>;
type ChooseTargetAction = Extract<EffectAction, { type: 'chooseTarget' }>;
type ReplacementTaggedAction = EffectAction & {
  targetReplacementEffectId?: string;
  targetReplacementProviderSourceCardId?: string;
};

function extractProvidersFromAbilities(
  G: GameState,
  playerId: string,
  turnPlayerId: string,
  card: CardInstance,
  abilities: CardAbility[],
): SubstitutionProvider[] {
  const providers: SubstitutionProvider[] = [];

  for (const ability of abilities) {
    if (ability.timing !== 'duringOpponentsTurn') continue;
    if (isAbilitySuppressed(card, ability, G, 'card')) continue;
    if (ability.namedOPT && isNamedAbilityUsed(G, playerId, ability.namedOPT)) continue;
    if (!conditionsMet(G, ability, card.gameCardId, playerId, { playerId, turnPlayerId })) continue;

    for (const action of ability.actions) {
      if (action.type === 'replacementEffect' && action.triggerSubstitution) {
        providers.push({
          card,
          substitution: action.triggerSubstitution,
          restrictions: action.restrictions,
          namedOPT: ability.namedOPT,
        });
      }
    }
  }

  return providers;
}

function getCardSubstitutionProviders(
  G: GameState,
  playerId: string,
  turnPlayerId: string,
  card: CardInstance,
): SubstitutionProvider[] {
  if (!card) return [];
  return extractProvidersFromAbilities(G, playerId, turnPlayerId, card, getAllAbilities(card, G));
}

function findSubstitutionProviders(
  G: GameState,
  playerId: string,
  turnPlayerId: string,
): SubstitutionProvider[] {
  const field = getPlayerField(G, playerId);
  const zones = [...field.frontLine, ...field.energyLine];
  return zones.flatMap((card) => getCardSubstitutionProviders(G, playerId, turnPlayerId, card));
}

function hasRequiredEnergy(
  G: GameState,
  playerId: string,
  card: CardInstance,
  turnPlayerId: string,
): boolean {
  if (resolveCardDefinition(card).type !== 'character') return false;
  const field = getPlayerField(G, playerId);
  const required = getMinimumRaidRequiredEnergy(G, card, playerId, turnPlayerId);
  return hasMatchingRequiredEnergy(G, field, playerId, card, required);
}

function buildReplacementAbility(
  base: CardAbility,
  choices: GeneratedReplacementChoice[],
): CardAbility {
  return {
    ...base,
    actions: [],
    choices: choices.map((c) => ({
      id: c.id,
      description: c.description,
      cost: c.cost,
      conditions: c.conditions,
      choicePlayer: c.choicePlayer,
      actions: c.actions,
      namedOPTsToMark: c.namedOPTsToMark,
    })),
  };
}

function getFieldEffectCostReplacements(
  G: GameState,
  card: CardInstance,
  playerId: string,
  timing: AbilityTiming,
): GrantCostReplacementAction[] {
  return getOperationFieldEffects(G, 'costReplacement', playerId)
    .filter(
      (effect) =>
        effect.targetCardId === card.gameCardId &&
        effect.timing === timing &&
        (!effect.restrictions ||
          matchesRestrictions(card, effect.restrictions, {
            G,
            sourceCardId: effect.sourceCardId,
            playerId,
          })),
    )
    .map((effect) => ({
      type: 'grantCostReplacement' as const,
      timing: effect.timing,
      replace: effect.replace,
      with: effect.with,
      optional: effect.optional,
      restrictions: effect.restrictions,
    }));
}

function getCostReplacementActions(
  G: GameState,
  card: CardInstance,
  playerId: string,
  timing: AbilityTiming,
): GrantCostReplacementAction[] {
  const turnPlayerId = getActiveTurnPlayerId(G, playerId);
  const abilityReplacements: GrantCostReplacementAction[] = [];
  for (const { action } of liveEffectProviders(
    G,
    card,
    { playerId, turnPlayerId },
    {
      route: 'self',
      selectAbility: ({ timing }) =>
        timing === 'continuous' || timing === 'duringYourTurn' || timing === 'duringOpponentsTurn',
      selectAction: (action) =>
        action.type === 'grantCostReplacement' &&
        !action.nextMatchingActivation &&
        action.timing === timing &&
        (!action.target || action.target === 'self'),
    },
  )) {
    if (
      action.type === 'grantCostReplacement' &&
      matchesRestrictions(card, action.restrictions, {
        G,
        sourceCardId: card.gameCardId,
        playerId,
      })
    )
      abilityReplacements.push(action);
  }
  return [...abilityReplacements, ...getFieldEffectCostReplacements(G, card, playerId, timing)];
}

function getApplicableCostReplacements(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
): GrantCostReplacementAction[] {
  if (timing !== 'activateMain' || !ability.cost) return [];
  const originalCost = ability.cost;
  const replacements = getCostReplacementActions(G, card, playerId, timing).filter((candidate) =>
    costReplacementApplies(originalCost, candidate),
  );
  const mandatory = replacements.find((candidate) => candidate.optional === false);
  return mandatory ? [mandatory] : replacements;
}

export function getAbilityPaymentOptions(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
): AbilityCost[] {
  const originalCost = ability.cost;
  if (!originalCost) return [];
  const waiver = quoteActivationWaiver(G, card, ability, playerId);
  if (waiver) return [waiver.cost];
  const replacements = getApplicableCostReplacements(G, card, ability, playerId, ability.timing);
  const costs = replacements.map((candidate) => replaceCost(originalCost, candidate));
  return replacements[0]?.optional === false ? costs : [originalCost, ...costs];
}

function costReplacementApplies(
  cost: AbilityCost | undefined,
  action: GrantCostReplacementAction,
): boolean {
  if (!cost?.ap || !action.replace.ap) return false;
  return cost.ap >= action.replace.ap;
}

function replaceCost(cost: AbilityCost, action: GrantCostReplacementAction): AbilityCost {
  const nextCost: AbilityCost = { ...cost };
  nextCost.ap = Math.max(0, (nextCost.ap ?? 0) - (action.replace.ap ?? 0)) || undefined;
  return {
    ...nextCost,
    ...action.with,
  };
}

function buildCostReplacementAbility(
  ability: CardAbility,
  originalCost: AbilityCost,
  replacements: GrantCostReplacementAction[],
): CardAbility {
  const originalActions = [...(ability.actions as EffectAction[])];
  const continuation = {
    actions: originalActions,
    namedOPTsToMark: ability.namedOPT ? [ability.namedOPT] : undefined,
    ...(ability.choices?.length ? { choices: ability.choices } : {}),
    ...(ability.noValidChoiceContinuation
      ? { noValidChoiceContinuation: ability.noValidChoiceContinuation }
      : {}),
  };
  const originalChoice = {
    ...continuation,
    id: CHOICE_PAY_ORIGINAL_COST,
    description: 'Pay the original cost.',
    cost: originalCost,
  };
  const replacementChoices = replacements.map((replacement, index) => ({
    ...continuation,
    id: index === 0 ? CHOICE_PAY_REPLACEMENT_COST : `${CHOICE_PAY_REPLACEMENT_COST}-${index + 1}`,
    description: Object.keys(replacement.with).length
      ? 'Pay the replacement cost.'
      : 'Activate without paying 1 AP.',
    cost: replaceCost(originalCost, replacement),
  }));

  return {
    ...ability,
    cost: undefined,
    namedOPT: undefined,
    actions: [],
    noValidChoiceContinuation: undefined,
    choices:
      replacements[0].optional === false
        ? replacementChoices
        : [originalChoice, ...replacementChoices],
  };
}

export function isAbilityCostChoice(id: string): boolean {
  return (
    id === CHOICE_PAY_ORIGINAL_COST ||
    id === CHOICE_PAY_REPLACEMENT_COST ||
    id.startsWith(`${CHOICE_PAY_REPLACEMENT_COST}-`)
  );
}

function applyCostReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
): AbilityReplacementResult | undefined {
  const originalCost = ability.cost;
  if (!originalCost) return undefined;
  const replacements = getApplicableCostReplacements(G, card, ability, playerId, timing);
  if (replacements.length === 0) return undefined;

  return {
    ability: buildCostReplacementAbility(ability, originalCost, replacements),
    requiresQueue: true,
    originalCost,
  };
}

function hasTargetReplacementPayload(
  effect: ReplacementFieldEffect,
): effect is ReplacementFieldEffect & {
  replacementEffectId: string;
  targetReplacement: NonNullable<ReplacementFieldEffect['targetReplacement']>;
} {
  return (
    effect.effectType === 'targetPromptReplacement' &&
    !!effect.replacementEffectId &&
    !!effect.targetReplacement
  );
}

function matcherApplies(
  G: GameState,
  effect: ReplacementFieldEffect,
  card: CardInstance,
  playerId: string,
  timing: AbilityTiming,
): boolean {
  const matcher = effect.activationMatcher;
  if (effect.playerId !== playerId) return false;
  if (matcher?.controller && matcher.controller !== 'self') return false;
  if (matcher?.timing && matcher.timing !== timing) return false;
  if (matcher?.sourceRestrictions) {
    return matchesRestrictions(card, matcher.sourceRestrictions, {
      G,
      sourceCardId: card.gameCardId,
      playerId,
    });
  }
  return true;
}

function valueMatches(expected: unknown, actual: unknown): boolean {
  if (expected === undefined) return true;
  return stableStringify(expected) === stableStringify(actual);
}

function stableStringify(value: unknown): string {
  if (!value || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((entry) => stableStringify(entry)).join(',')}]`;

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([left], [right]) => left.localeCompare(right));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
}

function normalizedNamedOptSet(namedOPTsToMark: string[] | undefined): string[] {
  return [...new Set(namedOPTsToMark ?? [])].sort();
}

/**
 * Declare rule-level equivalence among resolver-generated replacement branches.
 * Provider identity deliberately does not contribute to the key; every member
 * remains an independently dispatchable authoritative choice.
 */
function buildTriggerSubstitutionGroups(
  choices: GeneratedReplacementChoice[],
): TriggerSubstitutionEquivalenceGroup[] {
  const groupsByContract = new Map<string, GeneratedReplacementChoice[]>();

  for (const choice of choices) {
    const contract =
      choice.id === CHOICE_CONTINUE_TRIGGER
        ? `original:${choice.id}`
        : stableStringify({
            actions: choice.actions,
            cost: choice.cost,
            conditions: choice.conditions,
            choicePlayer: choice.choicePlayer,
            namedOPTsToMark: normalizedNamedOptSet(choice.namedOPTsToMark),
          });
    const group = groupsByContract.get(contract) ?? [];
    group.push(choice);
    groupsByContract.set(contract, group);
  }

  return [...groupsByContract.values()].map((members, index) => ({
    equivalenceGroupId: `trigger-substitution-${index}`,
    choiceIds: members.map((member) => member.id),
  }));
}

function targetActionMatches(action: EffectAction, expected: ChooseTargetAction): boolean {
  if (action.type !== expected.type) return false;
  if (!valueMatches(expected.target, action.target)) return false;
  if (!valueMatches(expected.count, action.count)) return false;
  if (!valueMatches(expected.restrictions, action.restrictions)) return false;
  if (!valueMatches(expected.targetGroups, action.targetGroups)) return false;
  return true;
}

function findReplacementActionIndex(actions: EffectAction[], expected: ChooseTargetAction): number {
  return actions.findIndex((action) => targetActionMatches(action, expected));
}

function buildReplacementActions(
  actions: EffectAction[],
  actionIndex: number,
  replacementAction: ChooseTargetAction,
  effect: ReplacementFieldEffect & { replacementEffectId: string },
): EffectAction[] {
  return actions.map((action, index) => {
    if (index !== actionIndex) return action;
    return {
      ...replacementAction,
      targetReplacementEffectId: effect.replacementEffectId,
      targetReplacementProviderSourceCardId: effect.sourceCardId,
    } as ReplacementTaggedAction;
  });
}

function findTargetReplacementEffect(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
):
  | {
      effect: ReplacementFieldEffect & {
        replacementEffectId: string;
        targetReplacement: NonNullable<ReplacementFieldEffect['targetReplacement']>;
      };
      actionIndex: number;
    }
  | undefined {
  const actions = ability.actions as EffectAction[];

  for (const effect of resolvedFieldEffects(G, 'replacementEffect')) {
    if (!hasTargetReplacementPayload(effect)) continue;
    if (!matcherApplies(G, effect, card, playerId, timing)) continue;

    const actionIndex = findReplacementActionIndex(actions, effect.targetReplacement.replace);
    if (actionIndex < 0) continue;

    const replacementTargets = getValidTargetsForAction(
      G,
      effect.targetReplacement.with,
      playerId,
      card.gameCardId,
    );
    if (replacementTargets.length === 0) continue;

    return { effect, actionIndex };
  }
}

function applyTargetPromptReplacement(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
): AbilityReplacementResult | undefined {
  if (timing !== 'activateMain') return undefined;

  const match = findTargetReplacementEffect(G, card, ability, playerId, timing);
  if (!match) return undefined;

  const originalActions = [...(ability.actions as EffectAction[])];
  const replacementActions = buildReplacementActions(
    originalActions,
    match.actionIndex,
    match.effect.targetReplacement.with,
    match.effect,
  );

  return {
    ability: buildReplacementAbility(ability, [
      {
        id: CHOICE_USE_ORIGINAL_TARGET,
        description: 'Use the original target.',
        actions: originalActions,
        namedOPTsToMark: ability.namedOPT ? [ability.namedOPT] : undefined,
      },
      {
        id: CHOICE_USE_REPLACEMENT_TARGET,
        description: 'Use the replacement target.',
        actions: replacementActions,
        namedOPTsToMark: ability.namedOPT ? [ability.namedOPT] : undefined,
      },
    ]),
    requiresQueue: true,
    originalCost: ability.cost,
  };
}

function buildContinueChoice(
  ability: CardAbility,
  currentType: TriggerType,
  usePrintedLabel: boolean,
) {
  return {
    id: CHOICE_CONTINUE_TRIGGER,
    description: (usePrintedLabel && ability.description) || `Continue with ${currentType} Trigger`,
    actions: [...(ability.actions as EffectAction[])],
  };
}

function getReplacementBranch(
  substitution: TriggerSubstitution,
  source?: CardInstance,
  sourceKey?: string,
): {
  description?: string;
  cost?: AbilityCost;
  actions: EffectAction[];
} {
  if (substitution.replacementAbility) {
    return substitution.replacementAbility;
  }

  return {
    actions:
      source && sourceKey
        ? createOnTriggerAbility(substitution.to, resolveCardDefinition(source).color, sourceKey).actions
        : [],
  };
}

function buildChainedChoices(
  G: GameState,
  providers: SubstitutionProvider[],
  provider: SubstitutionProvider,
  playerId: string,
  card: CardInstance,
  activeTurnPlayerId: string,
) {
  const sub = provider.substitution;
  const secondaryProviders = providers.filter(
    (p) => p.card.gameCardId !== provider.card.gameCardId && p.substitution.from.includes(sub.to),
  );

  return secondaryProviders.flatMap((secondaryProvider) => {
    const replacementBranch = getReplacementBranch(
      secondaryProvider.substitution,
      card,
      secondaryProvider.sourceKey,
    );
    const hasPlayAction = replacementBranch.actions.some((a) => a.type === 'playCard');
    const isAvailable = hasPlayAction
      ? hasRequiredEnergy(G, playerId, card, activeTurnPlayerId)
      : true;

    if (!isAvailable) return [];

    return [
      {
        id: `${CHOICE_CHAINED_SUBSTITUTE}-${provider.sourceKey ?? provider.card.gameCardId}-${secondaryProvider.sourceKey ?? secondaryProvider.card.gameCardId}`,
        description:
          replacementBranch.description ||
          `Change to ${secondaryProvider.substitution.to} Trigger (Chained via ${resolveCardDefinition(provider.card).name} & ${resolveCardDefinition(secondaryProvider.card).name})`,
        cost: replacementBranch.cost,
        actions: replacementBranch.actions,
        namedOPTsToMark: [provider.namedOPT, secondaryProvider.namedOPT].filter(
          (opt): opt is string => !!opt,
        ),
      },
    ];
  });
}

function buildDirectSubstituteChoice(provider: SubstitutionProvider, source: CardInstance) {
  const sub = provider.substitution;
  const replacementBranch = getReplacementBranch(sub, source, provider.sourceKey);
  return {
    id: `${CHOICE_SUBSTITUTE_TRIGGER}-${provider.sourceKey ?? provider.card.gameCardId}`,
    description:
      replacementBranch.description || `Change to ${sub.to} Trigger (via ${resolveCardDefinition(provider.card).name})`,
    cost: replacementBranch.cost,
    actions: replacementBranch.actions,
    namedOPTsToMark: provider.namedOPT ? [provider.namedOPT] : [],
  };
}

function getSourceTriggerRules(
  G: GameState,
  card: CardInstance,
  playerId: string,
  turnPlayerId: string,
) {
  return getAllAbilities(card, G).filter(
    (effect) =>
      effect.timing === 'continuous' &&
      (effect.raidPolicy === 'mandatoryIfAble' ||
        effect.actions.some(
          (action) =>
            action.type === 'replacementEffect' && action.effectType === 'triggerSubstitution',
        )) &&
      !isAbilitySuppressed(card, effect, G) &&
      (!effect.namedOPT || !isNamedAbilityUsed(G, playerId, effect.namedOPT)) &&
      conditionsMet(G, effect, card.gameCardId, playerId, {
        playerId,
        turnPlayerId,
        triggeringCardId: card.gameCardId,
      }),
  );
}

function getSourceSubstitutions(
  card: CardInstance,
  effects: CardAbility[],
): SubstitutionProvider[] {
  return effects.flatMap((effect) =>
    effect.actions.flatMap((action, index) =>
      action.type === 'replacementEffect' &&
      action.effectType === 'triggerSubstitution' &&
      action.triggerSubstitution &&
      action.activationMatcher?.timing === 'onTrigger'
        ? [
            {
              card,
              sourceKey: `${effect.id}-${index}`,
              substitution: action.triggerSubstitution,
              restrictions: action.restrictions,
              namedOPT: effect.namedOPT,
            },
          ]
        : [],
    ),
  );
}

function hasLegalPlayTarget(
  G: GameState,
  card: CardInstance,
  playerId: string,
  actions: EffectAction[],
) {
  return actions.every(
    (action) =>
      action.type !== 'playCard' ||
      action.target !== 'choice' ||
      getValidTargetsForAction(G, action, playerId, card.gameCardId).length > 0,
  );
}

function unchangedAbility(ability: CardAbility): AbilityReplacementResult {
  return { ability, requiresQueue: false, originalCost: ability.cost };
}

function resolveSubstitutionChoices(
  ability: CardAbility,
  choices: GeneratedReplacementChoice[],
  originalUnavailable: boolean,
): AbilityReplacementResult {
  const available = originalUnavailable ? choices.slice(1) : choices;
  if (available.length === 0) return unchangedAbility(ability);
  if (available.length === 1) {
    const [choice] = available;
    if (choice.id === CHOICE_CONTINUE_TRIGGER) return unchangedAbility(ability);
    // A sole legal, free mode needs no extra decision.
    if (!choice.namedOPTsToMark?.length && !choice.cost)
      return unchangedAbility({ ...ability, actions: choice.actions });
  }
  return {
    ability: buildReplacementAbility(ability, available),
    requiresQueue: true,
    originalCost: ability.cost,
    triggerSubstitutionEquivalenceGroups: buildTriggerSubstitutionGroups(available),
  };
}

function collectSubstitutionChoices(
  G: GameState,
  card: CardInstance,
  playerId: string,
  ability: CardAbility,
  turnPlayerId: string,
  providers: SubstitutionProvider[],
): AbilityReplacementResult {
  const currentType = ability.triggerType;
  if (!currentType) return unchangedAbility(ability);
  const matches = providers.filter(
    (provider) =>
      provider.substitution.from.includes(currentType) &&
      matchesRestrictions(card, provider.restrictions, {
        G,
        sourceCardId: provider.card.gameCardId,
        playerId,
      }),
  );
  if (!matches.length) return unchangedAbility(ability);

  const usePrintedLabel = matches.some(
    (provider) => provider.sourceKey && provider.substitution.to === currentType,
  );
  const original = buildContinueChoice(ability, currentType, usePrintedLabel);
  const choices: GeneratedReplacementChoice[] = [original];
  for (const provider of matches) {
    choices.push(...buildChainedChoices(G, providers, provider, playerId, card, turnPlayerId));
    const choice = buildDirectSubstituteChoice(provider, card);
    // A direct self-play must meet matching energy. Other plays have their own target checks.
    const playsTriggerCard = choice.actions.some(
      (action) => action.type === 'playCard' && action.target === 'self',
    );
    if (playsTriggerCard && !hasRequiredEnergy(G, playerId, card, turnPlayerId)) continue;
    if (!provider.sourceKey || hasLegalPlayTarget(G, card, playerId, choice.actions))
      choices.push(choice);
  }
  const originalUnavailable =
    matches.some((provider) => provider.sourceKey) &&
    !hasLegalPlayTarget(G, card, playerId, original.actions);
  return resolveSubstitutionChoices(ability, choices, originalUnavailable);
}

function applyLifeTriggerReplacements(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
): AbilityReplacementResult {
  const turnPlayerId = getActiveTurnPlayerId(G, playerId);
  const sourceEffects = getSourceTriggerRules(G, card, playerId, turnPlayerId);
  const effectiveAbility =
    ability.triggerType === 'raid' &&
    sourceEffects.some((effect) => effect.raidPolicy === 'mandatoryIfAble')
      ? { ...ability, raidPolicy: 'mandatoryIfAble' as const }
      : ability;
  const fieldProviders =
    turnPlayerId === playerId ? [] : findSubstitutionProviders(G, playerId, turnPlayerId);
  const providers = [...fieldProviders, ...getSourceSubstitutions(card, sourceEffects)];
  return collectSubstitutionChoices(G, card, playerId, effectiveAbility, turnPlayerId, providers);
}

export function applyAbilityReplacements(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
  timing: AbilityTiming,
): AbilityReplacementResult {
  const waiver = timing === 'activateMain' && quoteActivationWaiver(G, card, ability, playerId);
  if (waiver) {
    const waived = { ...ability, cost: waiver.cost };
    const replacement = applyTargetPromptReplacement(G, card, waived, playerId, timing);
    return {
      ability: replacement?.ability ?? waived,
      requiresQueue: true,
      originalCost: ability.cost,
      activationWaiverId: waiver.id,
    };
  }
  return (
    applyCostReplacement(G, card, ability, playerId, timing) ??
    applyTargetPromptReplacement(G, card, ability, playerId, timing) ??
    (timing === 'onTrigger'
      ? applyLifeTriggerReplacements(G, card, ability, playerId)
      : unchangedAbility(ability))
  );
}
