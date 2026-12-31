import { findPreviousRaidBase } from '../selectors/cardRuntime';
import { getPrintedAbilities } from '../selectors/cardDefinitionResolver';
import {
  AbilityTiming,
  CardAbility,
  CardChoice,
  CardInstance,
  GameState,
  CopyBaseAbilitiesAction,
} from '@core-types';
import { triggerAbilities } from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { checkAbilityPreamble } from '../effectResolver/logic/checkAbilityPreamble';
import {
  findCardById,
  getValidTargetsForAction,
  resolveTargetIds,
} from '../effectResolver/queries';
import { TargetAction } from '../effectResolver/queries/actionLike';
import { bindDonorRaidConditions } from '../effectResolver/queries/findCopyableAbility';
import { ResolverContext } from '../effectResolver/types';
import { queueAbilityInstance } from '../effectResolver/mutators/queueAbilityInstance';
import { recordResolvedAbilityGrant } from '../effectResolver/mutators/resolvedAbilityGrants';
import { getGrantedAbilities } from '../selectors/cardRuntime';

function copiedAbilityId(targetCardId: string, baseAbilityId: string): string {
  return `${targetCardId}-copied-base-${baseAbilityId}`;
}

function copiedSavedResultAbilityId(
  targetCardId: string,
  cardId: string,
  abilityId: string,
): string {
  return `${targetCardId}-copied-${cardId}-${abilityId}`;
}

function getSavedResultCards(G: GameState, resultKey: string): CardInstance[] {
  return (G.activeResolution?.savedActionResults?.[resultKey] ?? [])
    .map((cardId) => findCardById(G, cardId))
    .filter((card): card is CardInstance => !!card);
}

function getRaidedBaseCard(G: GameState, sourceCardId: string) {
  const sourceCard = findCardById(G, sourceCardId);
  if (!sourceCard?.cardsUnder?.length) return undefined;

  return (
    sourceCard.cardsUnder.find((card) => card.gameCardId === sourceCard.raidedCard) ??
    sourceCard.cardsUnder[sourceCard.cardsUnder.length - 1]
  );
}

function getSourceCards(
  G: GameState,
  action: CopyBaseAbilitiesAction,
  sourceCardId: string,
  playerId: string,
) {
  if (action.source === 'matchingCards') {
    return getValidTargetsForAction(
      G,
      { type: 'chooseTarget', target: 'all', restrictions: action.sourceRestrictions },
      playerId,
      sourceCardId,
    )
      .map((id) => findCardById(G, id))
      .filter((card): card is CardInstance => !!card);
  }

  if (action.source === 'savedResult') {
    return action.resultKey ? getSavedResultCards(G, action.resultKey) : [];
  }

  const baseCard = getRaidedBaseCard(G, sourceCardId);
  return baseCard ? [baseCard] : [];
}

function getTriggeringRaidBaseAbilities(
  ctx: ResolverContext | undefined,
  sourceCardId: string,
): { baseCardId: string; abilities: CardAbility[] } | undefined {
  const previous = ctx?.triggerContext?.triggeringCardPreviousState;
  const trigger = ctx?.triggerContext;
  if (!isCanonicalDepartedRaidContext(trigger, previous, sourceCardId)) return undefined;
  if (!previous?.raidBaseCardId) return undefined;
  const captured = findPreviousRaidBase(previous.cardsUnder ?? [], previous.raidBaseCardId);
  const abilities = previous.raidBaseAbilities ?? getPrintedAbilities(captured);
  if (!abilities.length) return undefined;
  return {
    baseCardId: previous.raidBaseCardId,
    abilities: abilities.map((ability) => ({
      ...ability,
      actions: ability.actions.map((action) => ({ ...action })),
    })),
  };
}

function isCanonicalDepartedRaidContext(
  trigger: ResolverContext['triggerContext'],
  previous: NonNullable<ResolverContext['triggerContext']>['triggeringCardPreviousState'],
  sourceCardId: string,
): boolean {
  if (!trigger || !previous) return false;
  return (
    hasDepartedSource(trigger, sourceCardId) &&
    hasDepartedFieldPath(trigger) &&
    hasCapturedRaidBase(previous)
  );
}

function hasDepartedSource(
  trigger: NonNullable<ResolverContext['triggerContext']>,
  sourceCardId: string,
): boolean {
  return trigger.triggeringCardId === sourceCardId;
}

function hasDepartedFieldPath(trigger: NonNullable<ResolverContext['triggerContext']>): boolean {
  return (
    trigger.destinationZone === 'sidelined' &&
    (trigger.previousZone === 'frontLine' || trigger.previousZone === 'energyLine')
  );
}

function hasCapturedRaidBase(
  previous: NonNullable<ResolverContext['triggerContext']>['triggeringCardPreviousState'],
): boolean {
  return !!previous?.isRaided && !!previous.raidBaseCardId;
}

function buildDepartedBaseChoiceAbility(
  sourceCardId: string,
  abilities: CardAbility[],
  timing: AbilityTiming,
): CardAbility {
  const choices: CardChoice[] = abilities.map((ability) => ({
    id: ability.id,
    description: ability.description ?? ability.id,
    ...(ability.conditions ? { conditions: [...ability.conditions] } : {}),
    ...(ability.cost ? { cost: { ...ability.cost } } : {}),
    actions: [],
    ...(ability.namedOPT ? { namedOPTsToMark: [ability.namedOPT] } : {}),
  }));
  choices.push({
    id: `${sourceCardId}-decline-departed-base`,
    description: 'Decline',
    actions: [],
  });
  return {
    id: `${sourceCardId}-departed-base-choice`,
    timing,
    description: 'Choose one ability from the departed Raid base.',
    actions: [],
    choices,
  };
}

function getCopyTimings(action: CopyBaseAbilitiesAction): Set<AbilityTiming> {
  return new Set<AbilityTiming>(
    (action.timings as AbilityTiming[] | undefined) ??
      (action.abilityTimings as AbilityTiming[] | undefined) ??
      (action.source === 'triggeringRaidBase'
        ? ['onPlayed', 'onSidelined']
        : ['onPlayed', 'onAttack']),
  );
}

function resolveTargetCards(
  G: GameState,
  action: CopyBaseAbilitiesAction,
  sourceCardId: string,
  playerId: string,
): CardInstance[] {
  if (!action.target || action.target === 'self') {
    const sourceCard = findCardById(G, sourceCardId);
    return sourceCard ? [sourceCard] : [];
  }

  const targetIds = resolveTargetIds(G, action as TargetAction, sourceCardId, playerId);
  return targetIds.map((id) => findCardById(G, id)).filter((card): card is CardInstance => !!card);
}

function buildCopiedAbilities(
  action: CopyBaseAbilitiesAction,
  targetCardId: string,
  sourceCards: CardInstance[],
  timings: Set<AbilityTiming>,
): CardAbility[] {
  return sourceCards.flatMap((card) =>
    getPrintedAbilities(card).flatMap((ability) => {
      if (!timings.has(ability.timing)) return [];
      const copy =
        action.source === 'matchingCards' ? bindDonorRaidConditions(ability, card) : ability;
      if (!copy) return [];

      return [
        {
          ...copy,
          id:
            action.source === 'savedResult' || action.source === 'matchingCards'
              ? copiedSavedResultAbilityId(targetCardId, card.gameCardId, ability.id)
              : copiedAbilityId(targetCardId, ability.id),
          duration: action.duration ?? 'permanent',
        },
      ];
    }),
  );
}

function triggerCopiedOnPlayedAbilities(
  G: GameState,
  newCopies: CardAbility[],
  targetCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): void {
  for (const ability of newCopies) {
    if (ability.timing === 'onPlayed') {
      triggerAbilities(
        G,
        'onPlayed',
        {
          playerId,
          sourceCardId: targetCardId,
          specificAbilityId: ability.id,
        },
        ctx,
      );
    }
  }
}

export const copyBaseAbilitiesHandler = (
  G: GameState,
  action: CopyBaseAbilitiesAction,
  sourceCardId: string,
  playerId: string,
  _lastCount: number,
  ctx?: ResolverContext,
): number => {
  const targetCards = resolveTargetCards(G, action, sourceCardId, playerId);
  if (targetCards.length === 0) return 0;

  const timings = getCopyTimings(action);
  const sourceCards = getSourceCards(G, action, sourceCardId, playerId);
  if (action.source === 'triggeringRaidBase' && action.activation === 'chooseOne') {
    return queueDepartedBaseChoiceIfEligible(G, action, sourceCardId, playerId, ctx);
  }
  if (sourceCards.length === 0) return 0;

  let totalNewCopies = 0;
  for (const targetCard of targetCards) {
    const copiedAbilities = buildCopiedAbilities(
      action,
      targetCard.gameCardId,
      sourceCards,
      timings,
    );
    const existingIds = new Set(getGrantedAbilities(targetCard, G).map((ability) => ability.id));
    const newCopies = copiedAbilities.filter((ability) => !existingIds.has(ability.id));
    for (const ability of newCopies) {
      recordResolvedAbilityGrant(G, ability, {
        targetCardId: targetCard.gameCardId,
        sourceCardId,
        sourceAbilityId: ctx?.sourceAbilityId,
        playerId,
      });
    }
    totalNewCopies += newCopies.length;

    if (action.triggerCopiedOnPlayed) {
      triggerCopiedOnPlayedAbilities(G, newCopies, targetCard.gameCardId, playerId, ctx);
    }
  }

  return totalNewCopies;
};

function queueDepartedBaseChoiceIfEligible(
  G: GameState,
  action: CopyBaseAbilitiesAction,
  sourceCardId: string,
  playerId: string,
  ctx?: ResolverContext,
): number {
  const captured = getTriggeringRaidBaseAbilities(ctx, sourceCardId);
  const abilities =
    captured?.abilities.filter(
      (ability) =>
        getCopyTimings(action).has(ability.timing) &&
        checkAbilityPreamble(G, ability, sourceCardId, playerId, true, ctx?.triggerContext) ===
          true,
    ) ?? [];
  if (!captured || abilities.length === 0) return 0;
  queueAbilityInstance(G, {
    ability: buildDepartedBaseChoiceAbility(
      sourceCardId,
      abilities,
      ctx?.sourceTiming ?? 'onSidelined',
    ),
    sourceCardId,
    playerId,
    context: ctx?.triggerContext ?? { playerId, triggeringCardId: sourceCardId },
    costPaid: true,
    departedBaseAbilityChoices: { baseCardId: captured.baseCardId, candidates: abilities },
  });
  return abilities.length;
}
