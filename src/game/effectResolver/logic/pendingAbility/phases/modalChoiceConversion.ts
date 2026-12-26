import { CardChoice, GameState, PendingAbility } from '@core-types';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex } from '@noble/hashes/utils';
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
import legacyAbilityHashes from './legacyChoiceSelectionOverrideAbilityHashes.json';

// Fingerprints retain exact membership for serialized pre-flag ability IDs.
// The original IDs belong to the host card data.
const legacyChoiceSelectionOverrideHashes = new Set(legacyAbilityHashes);

function isLegacyChoiceSelectionOverrideId(id: string): boolean {
  return legacyChoiceSelectionOverrideHashes.has(bytesToHex(sha256(id)));
}
export const CHOICE_CONVERSION_ACCEPT_ID = 'accept-choice-conversion';
export const CHOICE_CONVERSION_DECLINE_ID = 'decline-choice-conversion';

function allowsChoiceSelectionOverride(
  { ability, sourceCardId }: PendingAbility,
  offeredId?: string,
): boolean {
  if (ability.allowChoiceSelectionOverride !== undefined)
    return ability.allowChoiceSelectionOverride;

  // Resume a pre-flag offer only after the caller revalidates the exact effect.
  if (offeredId) return true;

  // Saved matches can contain serialized abilities from before the authored flag.
  const suffix = '-' + sourceCardId;
  const grant = '-granted-to' + suffix;
  const sourceScopedGrant = grant + '-by-';
  const grantStart = ability.id.lastIndexOf(sourceScopedGrant);
  let raw = ability.id;
  if (grantStart >= 0 && grantStart + sourceScopedGrant.length < raw.length) {
    raw = raw.slice(0, grantStart);
  } else if (raw.endsWith(grant)) {
    raw = raw.slice(0, -grant.length);
  }
  const id = raw.endsWith(suffix) ? raw.slice(0, -suffix.length) : raw;
  if (isLegacyChoiceSelectionOverrideId(id)) return true;

  return isLegacyCopiedChoiceOverride(id, sourceCardId);
}

function isLegacyCopiedChoiceOverride(id: string, sourceCardId: string): boolean {
  const marker = '-copied-from-';
  const index = id.lastIndexOf(marker);
  if (index > 0 && index + marker.length < id.length) {
    return isLegacyDonorAbility(id.slice(0, index), id.slice(index + marker.length));
  }
  const copiedPrefix = `${sourceCardId}-copied-`;
  if (!id.startsWith(copiedPrefix)) return false;
  const copiedId = id.slice(copiedPrefix.length);

  if (copiedId.startsWith('base-')) {
    const originalId = copiedId.slice('base-'.length);
    if (
      isLegacyChoiceSelectionOverrideId(originalId) ||
      isLegacyChoiceSelectionOverrideId(originalId.replace(/-[\w-]{21}$/, ''))
    ) {
      return true;
    }
  }

  // Matching-card and saved-result copies prefix the ability ID with the donor's Nano ID.
  const donorPrefix = copiedId.match(/^[\w-]{21}-/)?.[0];
  if (!donorPrefix) return false;
  return isLegacyDonorAbility(copiedId.slice(donorPrefix.length), donorPrefix.slice(0, -1));
}

function isLegacyDonorAbility(originalId: string, donor: string) {
  const donorSuffix = '-' + donor;
  return (
    isLegacyChoiceSelectionOverrideId(originalId) ||
    (originalId.endsWith(donorSuffix) &&
      isLegacyChoiceSelectionOverrideId(originalId.slice(0, -donorSuffix.length)))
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

  if (!allowsChoiceSelectionOverride(pending, offeredId)) return undefined;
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
