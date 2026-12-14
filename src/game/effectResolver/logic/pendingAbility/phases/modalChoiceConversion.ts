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

export const CONVERTIBLE_MODAL_DESCRIPTION_PATTERNS = [
  'choose one of the following',
  'choose one of the abilities listed below',
] as const;
export const CHOICE_CONVERSION_ACCEPT_ID = 'accept-choice-conversion';
export const CHOICE_CONVERSION_DECLINE_ID = 'decline-choice-conversion';

export function hasConvertibleModalDescription(description?: string): boolean {
  if (!description) return false;
  const normalized = description.toLowerCase();
  return CONVERTIBLE_MODAL_DESCRIPTION_PATTERNS.some((pattern) => normalized.includes(pattern));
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
  if (!hasConvertibleModalDescription(pending.ability.description)) return undefined;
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

  const sourceCard = findCardById(G, pending.sourceCardId);
  const sourceContainer = findCardContainer(G, pending.sourceCardId);
  if (!sourceCard || sourceContainer?.playerId !== activePlayerId) return undefined;

  return getOperationFieldEffects(G, 'choiceSelectionModeOverride', activePlayerId).find(
    (effect) => {
      if (offeredId && effect.id !== offeredId) return false;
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
