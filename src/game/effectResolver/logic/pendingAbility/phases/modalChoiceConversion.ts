import { CardChoice, GameState, PendingAbility } from '@core-types';
import {
  conditionsMet,
  findCardById,
  findCardContainer,
  matchesRestrictions,
} from '../../../queries';
import {
  consumeOperationEffectUses,
  getOperationFieldEffects,
  hasOperationEffectUses,
} from '../../../operationFieldEffects';
import legacyAbilityIds from './legacyChoiceSelectionOverrideAbilityIds.json';

const legacyChoiceSelectionOverrideIds = new Set(legacyAbilityIds);
export const CHOICE_CONVERSION_ACCEPT_ID = 'accept-choice-conversion';
export const CHOICE_CONVERSION_DECLINE_ID = 'decline-choice-conversion';

function allowsChoiceSelectionOverride({ ability, sourceCardId }: PendingAbility): boolean {
  if (ability.allowChoiceSelectionOverride !== undefined)
    return ability.allowChoiceSelectionOverride;

  // Saved matches can contain serialized abilities from before the authored flag.
  const suffix = '-' + sourceCardId;
  const grant = '-granted-to' + suffix;
  const raw = ability.id.endsWith(grant) ? ability.id.slice(0, -grant.length) : ability.id;
  const id = raw.endsWith(suffix) ? raw.slice(0, -suffix.length) : raw;
  if (legacyChoiceSelectionOverrideIds.has(id)) return true;

  return isLegacyCopiedChoiceOverride(id, sourceCardId);
}

function isLegacyCopiedChoiceOverride(id: string, sourceCardId: string): boolean {
  const marker = '-copied-from-';
  const index = id.lastIndexOf(marker);
  if (index > 0 && index + marker.length < id.length) {
    const donor = id.slice(index + marker.length);
    const original = id.slice(0, index);
    return (
      legacyChoiceSelectionOverrideIds.has(original) ||
      (original.endsWith('-' + donor) &&
        legacyChoiceSelectionOverrideIds.has(original.slice(0, -donor.length - 1)))
    );
  }
  const copiedPrefix = `${sourceCardId}-copied-`;
  if (!id.startsWith(copiedPrefix)) return false;
  const copiedId = id.slice(copiedPrefix.length);

  if (copiedId.startsWith('base-')) {
    const originalId = copiedId.slice('base-'.length);
    if (
      legacyChoiceSelectionOverrideIds.has(originalId) ||
      legacyChoiceSelectionOverrideIds.has(originalId.replace(/-[\w-]{21}$/, ''))
    ) {
      return true;
    }
  }

  // Matching-card and saved-result copies prefix the ability ID with the donor's Nano ID.
  const donorPrefix = copiedId.match(/^[\w-]{21}-/)?.[0];
  if (!donorPrefix) return false;
  const originalId = copiedId.slice(donorPrefix.length);
  const donorSuffix = `-${donorPrefix.slice(0, -1)}`;
  return (
    legacyChoiceSelectionOverrideIds.has(originalId) ||
    (originalId.endsWith(donorSuffix) &&
      legacyChoiceSelectionOverrideIds.has(originalId.slice(0, -donorSuffix.length)))
  );
}

function abilityChooseAllConditionMet(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
): boolean {
  if (!pending.ability?.chooseAllIf?.length) return false;

  return conditionsMet(
    G,
    { conditions: pending.ability.chooseAllIf },
    pending.sourceCardId,
    activePlayerId,
    pending.context,
  );
}

export function shouldResolveAllChoices(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  validChoices: CardChoice[],
): boolean {
  return getChoiceSelectionOverride(G, pending, activePlayerId, validChoices)?.to === 'chooseAll';
}

type ChoiceSelectionOverride = Extract<
  GameState['fieldEffects'][number],
  { type: 'choiceSelectionModeOverride' }
>;

export function getChoiceSelectionOverride(
  G: GameState,
  pending: PendingAbility,
  activePlayerId: string,
  validChoices: CardChoice[],
  offeredId?: string,
): ChoiceSelectionOverride | undefined {
  if (!pending.ability.choices?.length) return undefined;
  if (validChoices.some((choice) => !!choice.cost)) return undefined;

  if (!offeredId && abilityChooseAllConditionMet(G, pending, activePlayerId)) {
    return {
      type: 'choiceSelectionModeOverride',
      from: 'chooseOne',
      to: 'chooseAll',
      sourceCardId: pending.sourceCardId,
      playerId: activePlayerId,
      duration: 'turn',
    };
  }

  // A pre-flag save may already have offered this exact conversion. Only
  // grandfather that decision, and revalidate the effect and source below.
  const resumingOffer = offeredId && pending.ability.allowChoiceSelectionOverride === undefined;
  if (!resumingOffer && !allowsChoiceSelectionOverride(pending)) return undefined;
  const sourceCard = findCardById(G, pending.sourceCardId);
  const sourceContainer = findCardContainer(G, pending.sourceCardId);
  if (!sourceCard || sourceContainer?.playerId !== activePlayerId) return undefined;

  return getOperationFieldEffects(G, 'choiceSelectionModeOverride', activePlayerId).find(
    (effect) => {
      if (offeredId && (effect.id !== offeredId || !effect.optionalOnUse)) return false;
      if (!hasOperationEffectUses(effect)) return false;
      if (effect.from !== 'chooseOne') return false;
      if (effect.abilityTiming && effect.abilityTiming !== pending.ability.timing) return false;

      return matchesRestrictions(sourceCard, effect.restrictions, {
        G,
        playerId: activePlayerId,
        sourceCardId: effect.sourceCardId,
        skipProtectionCheck: true,
      });
    },
  );
}

export function consumeChoiceSelectionOverride(
  G: GameState,
  effect: ChoiceSelectionOverride,
): void {
  if (effect.useLimit !== undefined) consumeOperationEffectUses(G, [effect]);
}
