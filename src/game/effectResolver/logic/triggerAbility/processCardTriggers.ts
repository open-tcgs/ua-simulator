import { getPrintedAbilities } from '../../../selectors/cardDefinitionResolver';
import { passiveAttackGrants, printedSelfAttackGrants } from '../../queries/passiveAttackGrants';
import { AbilityTiming, CardAbility, CardInstance, GameState } from '@core-types';
import { ResolutionResult, ResolverContext, TriggerContext } from '../../types';
import { findCardContainer, shouldTriggerAbility } from '../../queries';
import { getAllAbilities, isCardAbilitiesSuppressed } from '../../../selectors/cardRuntime';
import { checkAbilityPreamble } from '../checkAbilityPreamble';
import { runPreValidation } from './preValidation';
import { handleOnTriggerFallback } from './onTriggerFallback';
import { handleAbilityActivation } from './handleAbilityActivation';
import type { TriggerAbilityOptions } from './triggerAbilities';
import { getPrintedAbilityTiming } from '@engine/utils';
import { bindDonorRaidConditions } from '../../queries/findCopyableAbility';

export function activateBorrowedAbilities(
  G: GameState,
  borrower: CardInstance,
  donor: CardInstance,
  playerId: string,
  timing: 'onAttack' | 'onPlayed',
  parentContext: TriggerContext,
): void {
  const context: TriggerContext = {
    ...parentContext,
    sourceCardId: borrower.gameCardId,
    triggeringCardId: borrower.gameCardId,
    specificAbilityId: undefined,
  };
  const abilities =
    timing === 'onPlayed'
      ? getPrintedAbilities(donor)
          .filter((ability) => ability.timing === 'onPlayed')
          .flatMap(getReplayableOnPlayed)
      : [
          ...getPrintedAbilities(donor),
          ...printedSelfAttackGrants(
            G,
            donor,
            playerId,
            {
              ...context,
              sourceCardId: donor.gameCardId,
              triggeringCardId: donor.gameCardId,
            },
            'onAttack',
          ),
        ];
  for (const ability of abilities) {
    if (getPrintedAbilityTiming(ability) !== timing) continue;
    const eligibleAbility = bindDonorRaidConditions(ability, donor);
    if (!eligibleAbility) continue;
    const borrowed = {
      ...eligibleAbility,
      id: `${borrower.gameCardId}-borrowed-${donor.gameCardId}-${ability.id}`,
    };
    // Queue under the borrower without broadcasting a new play or attack event.
    processSingleTrigger(G, borrower, borrowed, playerId, timing, context);
  }
}

/**
 * Filter and process all relevant abilities for a SINGLE candidate card.
 */
function shouldProcessCard(card: CardInstance, context: TriggerContext, G?: GameState): boolean {
  if (context.sourceCardId && card.gameCardId !== context.sourceCardId) return false;
  return !isCardAbilitiesSuppressed(card, G);
}

function resolveAbilityBuffer(ability: CardAbility, useBuffer: boolean): boolean {
  return !isRaidActivation(ability) && useBuffer;
}

function isRaidActivation(ability: CardAbility): boolean {
  return (
    ability.timing === 'onPlayed' &&
    (ability.id.includes('raid-activation') ||
      /^Raid:\s*Switch to active\b/i.test(ability.description ?? '') ||
      isRaidReadyOnly(ability))
  );
}

function isRaidReadyOnly(ability: CardAbility): boolean {
  const [action] = ability.actions;
  return (
    ability.actions.length === 1 &&
    !ability.choices?.length &&
    !ability.cost &&
    !ability.optional &&
    action?.type === 'switchState' &&
    action.target === 'self' &&
    action.state === 'active' &&
    checksOnlyCurrentRaidState(ability.conditions)
  );
}

function checksOnlyCurrentRaidState(conditions: CardAbility['conditions'] = []): boolean {
  const [condition] = conditions;
  return (
    conditions.length === 1 &&
    condition?.type === 'isRaided' &&
    condition.value !== false &&
    condition.checkProperty === undefined
  );
}

function resolveAbilityContext(
  G: GameState,
  ability: CardAbility,
  cardId: string,
  context: TriggerContext,
  ctx?: ResolverContext,
): ResolverContext | undefined {
  // A self de-Raid would invalidate the queued Raid movement choice.
  const waitsForRaidMovement =
    context.completedRaidCardId === cardId &&
    ability.actions.some((action) => action.type === 'deRaid' && action.target === 'self') &&
    G.pendingAbilities.some(
      (pending) =>
        pending.sourceCardId === cardId &&
        pending.context?.correlationId === context.correlationId &&
        isRaidActivation(pending.ability),
    );
  return waitsForRaidMovement ? undefined : ctx;
}

type TriggerSourceBasis = 'live' | 'life' | 'captured';

function triggerReadContext(G: GameState, sourceBasis: TriggerSourceBasis) {
  if (sourceBasis === 'captured') {
    return {
      abilities: undefined,
      cardSuppression: undefined,
      suppressionBasis: 'snapshot',
    } as const;
  }
  return {
    abilities: sourceBasis === 'life' ? undefined : G,
    cardSuppression: G,
    suppressionBasis: 'all',
  } as const;
}

export function processCardTriggers(
  G: GameState,
  card: CardInstance,
  pId: string,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
  useBuffer: boolean = false,
  options?: TriggerAbilityOptions,
  triggerDeduplicationKeys?: Set<string>,
  sourceBasis: TriggerSourceBasis = 'live',
): ResolutionResult | 'lifeCardSidelined' | void {
  const readContext = triggerReadContext(G, sourceBasis);
  if (!shouldProcessCard(card, context, readContext.cardSuppression)) return;

  const relevantAbilities = getRelevantAbilities(readContext.abilities, card, timing, context);

  const eligibleAbilities = relevantAbilities.filter(
    (ability) => !isUnqualifiedHandEndPhaseAbility(G, card, ability, timing),
  );
  for (const ability of eligibleAbilities) {
    const abilityUseBuffer = resolveAbilityBuffer(ability, useBuffer);
    const abilityContext = resolveAbilityContext(G, ability, card.gameCardId, context, ctx);
    const result = processSingleTrigger(
      G,
      card,
      ability,
      pId,
      timing,
      context,
      abilityContext,
      abilityUseBuffer,
      options,
      triggerDeduplicationKeys,
      readContext.suppressionBasis,
    );
    if (typeof result === 'object' && 'status' in result) {
      return result;
    }
  }

  // FALLBACK for onTrigger (Life damage): handle orphaned cards
  if (
    timing === 'onTrigger' &&
    context.sourceCardId === card.gameCardId &&
    handleOnTriggerFallback(G, card, pId, relevantAbilities)
  ) {
    return 'lifeCardSidelined';
  }
}

function isUnqualifiedHandEndPhaseAbility(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  timing: AbilityTiming,
): boolean {
  if (timing !== 'onEndTurnPhaseStart') return false;
  if (findCardContainer(G, card.gameCardId)?.zone !== 'hand') return false;
  return !(ability.conditions ?? []).some(
    (condition) => condition.type === 'zoneCheck' && condition.value === 'hand',
  );
}

function getRelevantAbilities(
  G: GameState | undefined,
  card: CardInstance,
  timing: AbilityTiming,
  context: TriggerContext,
): CardAbility[] {
  const { specificAbilityId, completedRaidCardId } = context;
  const combined = getAllAbilities(card, G);
  if (G && (timing === 'onAttack' || timing === 'onAttackUnblocked')) {
    combined.push(...passiveAttackGrants(G, card, context, timing));
  } else if (G && timing === 'onAttackWin' && context.triggeringCardId === card.gameCardId) {
    combined.push(...printedSelfAttackGrants(G, card, context.playerId, context, timing));
  }
  let filtered = combined.filter((a) => a.timing === timing);
  if (specificAbilityId) {
    filtered = filtered.filter((a) => a.id.startsWith(specificAbilityId));
  }
  if (timing !== 'onPlayed') return filtered;
  if (completedRaidCardId !== card.gameCardId) return filtered.flatMap(getReplayableOnPlayed);

  const printedAbilities = filtered.filter((ability) => !isRaidActivation(ability));
  return [...filtered.filter(isRaidActivation), ...printedAbilities];
}

function getReplayableOnPlayed(ability: CardAbility): CardAbility[] {
  if (!isRaidActivation(ability)) return [ability];

  // Saved cards can still carry the legacy combined Raid and printed ability.
  const description = ability.description?.split(/(?:\[When Played\]|When Played:)\s*/i, 2)[1];
  const [ready, ...actions] = ability.actions;
  if (
    !description ||
    ready?.type !== 'switchState' ||
    ready.target !== 'self' ||
    ready.state !== 'active' ||
    actions.length === 0
  )
    return [];

  return [
    {
      ...ability,
      id: ability.id.replace('raid-activation', 'when-played'),
      description,
      actions,
      choices: ability.choices?.filter(
        ({ id }) => id !== 'move-to-front' && id !== 'stay-in-energy',
      ),
    },
  ];
}

function shouldPrevalidateTrigger(
  timing: AbilityTiming,
  ability: CardAbility,
  options?: TriggerAbilityOptions,
): boolean {
  // A printed Raid's no-Raid outcome belongs to activation, not reveal cleanup.
  return (
    !options?.deferLifeTriggerPreValidation &&
    !(timing === 'onTrigger' && ability.triggerType === 'raid')
  );
}

function abilityForTriggerCollection(
  G: GameState,
  ability: CardAbility,
  useBuffer: boolean,
): CardAbility {
  const { cost } = ability;
  // A pending parent can change the AP available to pay for an optional removal response.
  if (
    !useBuffer ||
    !G.activeResolution ||
    ability.timing !== 'onRemoved' ||
    !ability.optional ||
    !cost?.ap
  ) {
    return ability;
  }
  return { ...ability, cost: { ...cost, ap: undefined } };
}

function processSingleTrigger(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  pId: string,
  timing: AbilityTiming,
  context: TriggerContext,
  ctx?: ResolverContext,
  useBuffer: boolean = false,
  options?: TriggerAbilityOptions,
  triggerDeduplicationKeys?: Set<string>,
  suppressionBasis: 'all' | 'snapshot' = 'all',
): ResolutionResult | void {
  if (!shouldTriggerAbility(card, ability, context, G, suppressionBasis)) return;

  const scopedDedupeKey = getScopedTriggerKey(ability, pId);
  if (scopedDedupeKey && triggerDeduplicationKeys?.has(scopedDedupeKey)) return;

  const collectionAbility = abilityForTriggerCollection(G, ability, useBuffer);
  if (
    !checkAbilityPreamble(G, collectionAbility, card.gameCardId, pId, true, context, undefined, {
      isTriggerCollection: true,
    })
  )
    return;

  if (shouldPrevalidateTrigger(timing, ability, options)) {
    const validation = runPreValidation(G, card, ability, pId, timing);
    if (!validation.valid) return;
  }

  reserveTriggerKey(triggerDeduplicationKeys, scopedDedupeKey);

  return handleAbilityActivation(G, card, ability, pId, timing, context, ctx, useBuffer);
}

function getScopedTriggerKey(ability: CardAbility, playerId: string): string | undefined {
  return ability.triggerDeduplicationKey
    ? `${playerId}:${ability.triggerDeduplicationKey}`
    : undefined;
}

function reserveTriggerKey(keys: Set<string> | undefined, key: string | undefined): void {
  if (key) keys?.add(key);
}
