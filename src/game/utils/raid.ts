import type { CardDefinition } from '../../types/card/publicTypes';
import { resolveCardDefinition } from '../selectors/cardDefinitionResolver';
import { hasEffectiveKeyword } from '../effectResolver/queries/cardKeywords';
import type { AbilityTiming } from '../../types/abilities/timing';
import type { CardInstance as Card } from '../../types/card/publicTypes';
import type { GameState } from '../../types/gameState/state';
import type {
  CardAbility,
  EffectAction,
  GrantedAbilityValue,
} from '../../types/actions/publicTypes';
import type { ReplacementEffectAction } from '../../types/actions/families';
import { evaluateConditions } from '../effectResolver/conditions/evaluateConditions';
import { isAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import { getAllAbilities } from '../selectors/cardRuntime';
import { matchesAffinity, matchesName } from './card-utils';
import {
  getActiveConditionalAliasNames,
  getEffectiveCardName,
} from '../effectResolver/queries/getEffectiveCardName';
import { checkCardMatch } from '../effectResolver/queries/cardMatch/pipeline';
import { RaidKeywordSchema } from '../../types/card/schema';
import {
  CardRestrictionsSchema,
  type CardRestrictions,
} from '../../types/rules/restrictions/schema';
import type { RevealCardSnapshot } from '../../types/gameEvent/reveal';

type RaidSourceLike = Pick<
  CardDefinition,
  'raidTargets' | 'steppedRaidTargets' | 'raidTargetRestrictions' | 'keywords'
> & {
  name?: string;
};

type RaidSource = RaidSourceLike | Card;

function printedSource(source: RaidSource): RaidSourceLike {
  return 'gameCardId' in source ? resolveCardDefinition(source) : source;
}

type RaidNameContext = {
  G?: GameState;
  playerId?: string;
  timing?: AbilityTiming;
  effectiveName?: (card: Card) => string;
};

function getPrintedRaidKeyword(card: RaidSourceLike) {
  const candidate = card.keywords?.raid;
  const parsed = RaidKeywordSchema.safeParse(candidate);
  return parsed.success ? parsed.data : undefined;
}

/** Printed Raid identity only; temporary granted permissions are excluded. */
export function isPrintedRaidCard(
  card: Pick<
    RaidSourceLike,
    'raidTargets' | 'steppedRaidTargets' | 'raidTargetRestrictions' | 'keywords'
  >,
): boolean {
  return (
    (card.raidTargets?.length ?? 0) > 0 ||
    (card.steppedRaidTargets?.length ?? 0) > 0 ||
    (card.raidTargetRestrictions?.length ?? 0) > 0 ||
    getPrintedRaidKeyword(card) !== undefined
  );
}

export function getPrintedRaidSnapshot(
  card: RaidSourceLike,
): Pick<
  RevealCardSnapshot,
  'raidMetadata' | 'raidTargets' | 'steppedRaidTargets' | 'raidTargetRestrictions' | 'printedRaid'
> {
  const snapshot: Pick<
    RevealCardSnapshot,
    'raidMetadata' | 'raidTargets' | 'steppedRaidTargets' | 'raidTargetRestrictions' | 'printedRaid'
  > = { raidMetadata: isPrintedRaidCard(card) ? 'printed' : 'nonRaid' };
  if (!isPrintedRaidCard(card)) return snapshot;
  if (card.raidTargets?.length) snapshot.raidTargets = [...card.raidTargets];
  if (card.steppedRaidTargets?.length) snapshot.steppedRaidTargets = [...card.steppedRaidTargets];
  if (card.raidTargetRestrictions?.length) {
    snapshot.raidTargetRestrictions = card.raidTargetRestrictions.flatMap((restriction) => {
      const parsed = CardRestrictionsSchema.safeParse(restriction);
      return parsed.success ? [parsed.data] : [];
    });
  }
  const printedRaid = getPrintedRaidKeyword(card);
  if (printedRaid) snapshot.printedRaid = structuredClone(printedRaid);
  return snapshot;
}

/**
 * Checks if a card matches any of the specified raid targets.
 * Supports matching by card number (e.g., "KMY-001") or card name (e.g., "Sample Unit").
 *
 * @param raidSource Raid source card
 * @param targetCard The card to check against
 * @param context Optional game state and player context for dynamic ability condition evaluation
 * @returns true if the card matches any of the raid targets
 */
export function isRaidTargetMatch(
  raidSource: RaidSource | undefined,
  targetCard: Card,
  context?: RaidNameContext,
): boolean {
  if (!raidSource || hasEffectiveKeyword(targetCard, 'cantBeRaided', context?.G)) return false;
  return matchesEligibleRaidTarget(raidSource, targetCard, context);
}

function matchesEligibleRaidTarget(
  raidSource: RaidSource,
  targetCard: Card,
  context?: RaidNameContext,
) {
  const definition = printedSource(raidSource);
  const printed = getPrintedRaidKeyword(definition);
  const stepped = definition.steppedRaidTargets ?? printed?.steppedRaidTargets ?? [];
  if (targetCard.isRaided) {
    return matchesSteppedTarget(targetCard, stepped, printed, context);
  }
  if (printed?.onlySteppedRaid) return false;
  if (!stepped.length && !hasOrdinaryRaidTargets(definition)) return false;
  return matchesUnraidedTarget(raidSource, targetCard, context);
}

function matchesSteppedTarget(
  card: Card,
  targets: readonly string[],
  printed: ReturnType<typeof getPrintedRaidKeyword>,
  context?: RaidNameContext,
) {
  if (!targets.length) return false;
  if (printed?.steppedRaidTargetNotRaidedThisTurn && playedThisTurn(card, context)) return false;
  return matchesRaidTargets(card, targets, context);
}

function hasOrdinaryRaidTargets(card: RaidSourceLike) {
  return Boolean(card.raidTargets?.length || card.raidTargetRestrictions?.length);
}

function playedThisTurn(card: Card, context?: RaidNameContext) {
  return context?.G?.turnHistory.events.some(
    (event) =>
      event.type === 'playedCard' &&
      event.cardId === card.gameCardId &&
      (!context.playerId || event.playerId === context.playerId),
  );
}

function matchesRaidTargets(card: Card, targets: readonly string[], context?: RaidNameContext) {
  return targets.some(
    (target) =>
      matchesRaidCriteria(card, target) ||
      matchesName(resolveCardDefinition(card), target, {
        effectiveName: context?.effectiveName?.(card),
        additionalNames: liveAdditionalNames(card, context),
      }),
  );
}

function matchesUnraidedTarget(source: RaidSource, card: Card, context?: RaidNameContext) {
  const { raidTargets: targets = [], raidTargetRestrictions: restrictions = [] } = printedSource(source);
  if (hasOrdinaryRaidTargets(resolveCardDefinition(card))) return false;
  if (matchesGrantedRaidPermission(card, source, context)) return true;
  return (
    matchesRaidTargets(card, targets, context) ||
    restrictions.some((restriction) => matchesRaidTargetRestriction(card, restriction, context))
  );
}

export function hasGrantedRaidTargetAbility(
  targetCard: Card,
  raidSource?: RaidSource,
  context?: RaidNameContext,
): boolean {
  if (hasEffectiveKeyword(targetCard, 'cantBeRaided', context?.G)) return false;
  return matchesGrantedRaidPermission(targetCard, raidSource, context);
}

function matchesGrantedRaidPermission(
  targetCard: Card,
  raidSource?: RaidSource,
  context?: RaidNameContext,
): boolean {
  return getAllAbilities(targetCard, context?.G).some(
    (ability) =>
      allowsRaidGrant(ability, targetCard, context) &&
      (ability.actions ?? [])
        .flatMap(raidReplacements)
        .some((action) => matchesRaidGrant(action, raidSource, context)),
  );
}

function allowsRaidGrant(ability: CardAbility, card: Card, context?: RaidNameContext): boolean {
  if (
    ability.timing !== 'continuous' ||
    isAbilitySuppressed(card, ability.timing, context?.G, 'card')
  )
    return false;
  if (!ability.conditions?.length) return true;
  if (!context?.G || !context.playerId) return false;
  return evaluateConditions(context.G, ability.conditions, card.gameCardId ?? '', context.playerId);
}

function isRaidReplacement(action: unknown): action is ReplacementEffectAction {
  if (typeof action !== 'object' || action === null) return false;
  const candidate = action as { type?: unknown; effectType?: unknown };
  return candidate.type === 'replacementEffect' && candidate.effectType === 'raidTarget';
}

function raidReplacements(action: EffectAction): ReplacementEffectAction[] {
  if (isRaidReplacement(action)) return [action];
  if (action.type !== 'gainAbility' || action.target !== 'self') return [];
  const actions = (action.grantedAbility as Pick<GrantedAbilityValue, 'actions'> | undefined)
    ?.actions as unknown;
  return Array.isArray(actions) ? actions.filter(isRaidReplacement) : [];
}

function matchesRaidGrant(
  action: ReplacementEffectAction,
  source?: RaidSource,
  context?: RaidNameContext,
): boolean {
  const timing = action.activationMatcher?.timing;
  if (timing && timing !== (context?.timing ?? context?.G?.activeResolution?.ability?.timing))
    return false;
  return matchesRaidSource(action, source, context);
}

function liveAdditionalNames(card: RaidSource, context?: RaidNameContext) {
  if (!context?.G || !('gameCardId' in card) || !card.gameCardId) return undefined;
  return getActiveConditionalAliasNames(context.G, card, context.playerId);
}

function raidSourceName(source: RaidSource, context?: RaidNameContext) {
  if (!('gameCardId' in source)) return source.name;
  if (context?.effectiveName) return context.effectiveName(source);
  return context?.G ? getEffectiveCardName(context.G, source, context.playerId) : undefined;
}

function matchesRaidSource(
  action: ReplacementEffectAction,
  source?: RaidSource,
  context?: RaidNameContext,
): boolean {
  const restrictions = action.restrictions;
  if (!restrictions) return true;
  if (
    restrictions.name &&
    (!source ||
      !matchesName(printedSource(source) as CardDefinition, restrictions.name, {
        effectiveName: raidSourceName(source, context),
        additionalNames: liveAdditionalNames(source, context),
      }))
  )
    return false;
  if (restrictions.hasRaid && (!source || !isPrintedRaidCard(printedSource(source)))) return false;
  return matchesRemainingRaidSourceRestrictions(restrictions, source, context);
}

/**
 * Restriction fields other than `name` and `hasRaid` (which keep their
 * existing Raid-permission behavior above) are checked against the Raid source
 * with the normal card filter pipeline, without targeting protection.
 */
function matchesRemainingRaidSourceRestrictions(
  restrictions: CardRestrictions,
  source: RaidSource | undefined,
  context?: RaidNameContext,
): boolean {
  const rest: Record<string, unknown> = { ...restrictions };
  delete rest.name;
  delete rest.hasRaid;
  if (!Object.values(rest).some((value) => value !== undefined)) return true;
  if (!source) return false;
  // Descriptors may omit `name`; give them one so definition resolution treats
  // them as printed data instead of looking up a registry definition.
  const candidate = (
    'gameCardId' in source ? source : { ...source, gameCardId: '', name: source.name ?? '' }
  ) as Card;
  return checkCardMatch(candidate, rest as CardRestrictions, {
    G: context?.G,
    playerId: context?.playerId,
    effectiveName: raidSourceName(source, context),
  });
}

function matchesRaidCriteria(targetCard: Card, target: string): boolean {
  const normalized = target.trim().toLowerCase();
  const match = normalized.match(
    /^(purple|red|blue|green|yellow) character with (\d+) or less required energy$/,
  );
  if (!match) return false;

  const [, color, requiredEnergyMax] = match;
  return (
    resolveCardDefinition(targetCard).type === 'character' &&
    resolveCardDefinition(targetCard).color === color &&
    typeof resolveCardDefinition(targetCard).requiredEnergy === 'number' &&
    resolveCardDefinition(targetCard).requiredEnergy <= Number(requiredEnergyMax)
  );
}

function matchesRaidTargetRestriction(
  targetCard: Card,
  restriction: CardRestrictions,
  context?: RaidNameContext,
): boolean {
  if (restriction.anyOf) {
    return restriction.anyOf.some((entry) =>
      matchesRaidTargetRestriction(targetCard, entry, context),
    );
  }
  if (restriction.type && resolveCardDefinition(targetCard).type !== restriction.type) return false;
  if (restriction.color && !restriction.color.includes(resolveCardDefinition(targetCard).color)) return false;
  if (!matchesRestrictedName(targetCard, restriction, context)) return false;
  if (!matchesRestrictedAffinity(targetCard, restriction)) return false;
  if (!matchesRestrictedEnergy(targetCard, restriction)) return false;
  return matchesRestrictedCardNumber(targetCard, restriction);
}

function matchesRestrictedCardNumber(targetCard: Card, restriction: CardRestrictions) {
  if (restriction.cardNumber !== undefined) {
    const cardNumbers = Array.isArray(restriction.cardNumber)
      ? restriction.cardNumber
      : [restriction.cardNumber];
    if (!cardNumbers.includes(targetCard.cardNumber)) return false;
  }

  return true;
}

function matchesRestrictedName(
  targetCard: Card,
  restriction: CardRestrictions,
  context?: RaidNameContext,
): boolean {
  if (
    restriction.name &&
    !matchesName(resolveCardDefinition(targetCard), restriction.name, {
      effectiveName: context?.effectiveName?.(targetCard),
      additionalNames: liveAdditionalNames(targetCard, context),
    })
  )
    return false;
  if (
    restriction.excludeName &&
    matchesName(resolveCardDefinition(targetCard), restriction.excludeName, {
      effectiveName: context?.effectiveName?.(targetCard),
      additionalNames: liveAdditionalNames(targetCard, context),
    })
  )
    return false;
  return true;
}

function matchesRestrictedAffinity(targetCard: Card, restriction: CardRestrictions): boolean {
  if (restriction.affinity && !matchesAffinity(resolveCardDefinition(targetCard).affinities, restriction.affinity))
    return false;
  if (restriction.notAffinity && matchesAffinity(resolveCardDefinition(targetCard).affinities, restriction.notAffinity))
    return false;
  if (restriction.hasAnyAffinity !== undefined) {
    const affinities = resolveCardDefinition(targetCard).affinities?.trim();
    const hasAffinity = !!affinities && affinities.length > 0 && affinities !== '-';
    if (restriction.hasAnyAffinity !== hasAffinity) return false;
  }
  return true;
}

function matchesRestrictedEnergy(targetCard: Card, restriction: CardRestrictions): boolean {
  if (restriction.energyMin !== undefined && resolveCardDefinition(targetCard).requiredEnergy < restriction.energyMin)
    return false;
  if (restriction.energyMax !== undefined && resolveCardDefinition(targetCard).requiredEnergy > restriction.energyMax)
    return false;
  if (
    restriction.effectiveRequiredEnergyMin !== undefined &&
    resolveCardDefinition(targetCard).requiredEnergy < restriction.effectiveRequiredEnergyMin
  )
    return false;
  if (
    restriction.effectiveRequiredEnergyMax !== undefined &&
    resolveCardDefinition(targetCard).requiredEnergy > restriction.effectiveRequiredEnergyMax
  )
    return false;
  return true;
}
