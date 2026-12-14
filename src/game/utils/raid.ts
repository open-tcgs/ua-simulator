import { hasEffectiveKeyword } from '../effectResolver/queries/cardKeywords';
import type { AbilityTiming } from '../../types/abilities/timing';
import type { Card } from '../../types/card/publicTypes';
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
import { RaidKeywordSchema } from '../../types/card/schema';
import {
  CardRestrictionsSchema,
  type CardRestrictions,
} from '../../types/rules/restrictions/schema';
import type { RevealCardSnapshot } from '../../types/gameEvent/reveal';

type RaidSourceLike = Pick<
  Card,
  'raidTargets' | 'steppedRaidTargets' | 'raidTargetRestrictions' | 'keywords'
> & {
  name?: string;
};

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
 * Supports matching by card number (e.g., "KMY-001") or card name (e.g., "Shinji Ikari").
 *
 * @param raidSource Raid source card
 * @param targetCard The card to check against
 * @param context Optional game state and player context for dynamic ability condition evaluation
 * @returns true if the card matches any of the raid targets
 */
export function isRaidTargetMatch(
  raidSource: RaidSourceLike | undefined,
  targetCard: Card,
  context?: RaidNameContext,
): boolean {
  if (!raidSource || hasEffectiveKeyword(targetCard, 'cantBeRaided', context?.G)) return false;
  return matchesEligibleRaidTarget(raidSource, targetCard, context);
}

function matchesEligibleRaidTarget(
  raidSource: RaidSourceLike,
  targetCard: Card,
  context?: RaidNameContext,
) {
  const printed = getPrintedRaidKeyword(raidSource);
  const stepped = raidSource.steppedRaidTargets ?? printed?.steppedRaidTargets ?? [];
  if (targetCard.isRaided) {
    return matchesSteppedTarget(targetCard, stepped, printed, context);
  }
  if (printed?.onlySteppedRaid) return false;
  if (!stepped.length && !hasOrdinaryRaidTargets(raidSource)) return false;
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
      matchesName(card, target, { effectiveName: context?.effectiveName?.(card) }),
  );
}

function matchesUnraidedTarget(source: RaidSourceLike, card: Card, context?: RaidNameContext) {
  const targets = source.raidTargets ?? [];
  const restrictions = source.raidTargetRestrictions ?? [];
  if (hasOrdinaryRaidTargets(card)) return false;
  if (matchesGrantedRaidPermission(card, source, context)) return true;
  return (
    matchesRaidTargets(card, targets, context) ||
    restrictions.some((restriction) => matchesRaidTargetRestriction(card, restriction, context))
  );
}

export function hasGrantedRaidTargetAbility(
  targetCard: Card,
  raidSource?: RaidSourceLike,
  context?: RaidNameContext,
): boolean {
  if (hasEffectiveKeyword(targetCard, 'cantBeRaided', context?.G)) return false;
  return matchesGrantedRaidPermission(targetCard, raidSource, context);
}

function matchesGrantedRaidPermission(
  targetCard: Card,
  raidSource?: RaidSourceLike,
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
  source?: RaidSourceLike,
  context?: RaidNameContext,
): boolean {
  const timing = action.activationMatcher?.timing;
  if (timing && timing !== (context?.timing ?? context?.G?.activeResolution?.ability?.timing))
    return false;
  return matchesRaidSource(action, source, context);
}

function matchesRaidSource(
  action: ReplacementEffectAction,
  source?: RaidSourceLike,
  context?: RaidNameContext,
): boolean {
  const restrictions = action.restrictions;
  if (!restrictions) return true;
  if (
    restrictions.name &&
    (!source ||
      !matchesName(source as Card, restrictions.name, {
        effectiveName: context?.effectiveName?.(source as Card),
      }))
  )
    return false;
  if (restrictions.hasRaid && (!source || !isPrintedRaidCard(source))) return false;
  return true;
}

function matchesRaidCriteria(targetCard: Card, target: string): boolean {
  const normalized = target.trim().toLowerCase();
  const match = normalized.match(
    /^(purple|red|blue|green|yellow) character with (\d+) or less required energy$/,
  );
  if (!match) return false;

  const [, color, requiredEnergyMax] = match;
  return (
    targetCard.type === 'character' &&
    targetCard.color === color &&
    typeof targetCard.requiredEnergy === 'number' &&
    targetCard.requiredEnergy <= Number(requiredEnergyMax)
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
  if (restriction.type && targetCard.type !== restriction.type) return false;
  if (restriction.color && !restriction.color.includes(targetCard.color)) return false;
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
    !matchesName(targetCard, restriction.name, {
      effectiveName: context?.effectiveName?.(targetCard),
    })
  )
    return false;
  if (
    restriction.excludeName &&
    matchesName(targetCard, restriction.excludeName, {
      effectiveName: context?.effectiveName?.(targetCard),
    })
  )
    return false;
  return true;
}

function matchesRestrictedAffinity(targetCard: Card, restriction: CardRestrictions): boolean {
  if (restriction.affinity && !matchesAffinity(targetCard.affinities, restriction.affinity))
    return false;
  if (restriction.notAffinity && matchesAffinity(targetCard.affinities, restriction.notAffinity))
    return false;
  if (restriction.hasAnyAffinity !== undefined) {
    const affinities = targetCard.affinities?.trim();
    const hasAffinity = !!affinities && affinities.length > 0 && affinities !== '-';
    if (restriction.hasAnyAffinity !== hasAffinity) return false;
  }
  return true;
}

function matchesRestrictedEnergy(targetCard: Card, restriction: CardRestrictions): boolean {
  if (restriction.energyMin !== undefined && targetCard.requiredEnergy < restriction.energyMin)
    return false;
  if (restriction.energyMax !== undefined && targetCard.requiredEnergy > restriction.energyMax)
    return false;
  if (
    restriction.effectiveRequiredEnergyMin !== undefined &&
    targetCard.requiredEnergy < restriction.effectiveRequiredEnergyMin
  )
    return false;
  if (
    restriction.effectiveRequiredEnergyMax !== undefined &&
    targetCard.requiredEnergy > restriction.effectiveRequiredEnergyMax
  )
    return false;
  return true;
}
