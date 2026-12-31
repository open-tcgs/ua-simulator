import { cardStorage } from './cardStorage';
import { getAllAbilities } from '../selectors/cardRuntime';
import type { CardInstance, Field, GameState } from '@core-types';
import { setCardVisibilityPublic } from '../visibility';
import {
  triggerAbilities,
  type TriggerAbilityOptions,
} from '../effectResolver/logic/triggerAbility/triggerAbilities';
import { isAbilitySuppressed } from '../effectResolver/queries/isAbilitySuppressed';
import type { TriggerContext } from '../effectResolver/types';
import type { UnderCardMovement } from '../../types/gameEvent/underCardMovement';
import { triggerUnderCardSideline } from './underCardDeparture';

export function getSidelineEntryAbilityIds(G: GameState, card?: CardInstance): string[] {
  if (!card) return [];
  return getAllAbilities(card, G)
    .filter(
      (ability) => ability.timing === 'onSidelineEntry' && !isAbilitySuppressed(card, ability, G),
    )
    .map((ability) => ability.id);
}

export function triggerSidelineEntry(
  G: GameState,
  card: CardInstance,
  context: TriggerContext,
  abilityIds = getSidelineEntryAbilityIds(G, card),
  options?: TriggerAbilityOptions,
): void {
  if (G.pendingGameEnd || context.previousZone === 'sidelined') return;
  for (const specificAbilityId of abilityIds) {
    triggerAbilities(
      G,
      'onSidelineEntry',
      {
        ...context,
        destinationZone: 'sidelined',
        sourceCardId: card.gameCardId,
        triggeringCardId: card.gameCardId,
        specificAbilityId,
      },
      undefined,
      [],
      true,
      options,
    );
  }
}

/** Some placement paths have already extracted the card and bypass moveCard. */
export function placeCardInSideline(
  G: GameState,
  field: Field,
  card: CardInstance,
  previousZone: string,
  causeCardId?: string,
  underCardMovement?: UnderCardMovement,
): void {
  cardStorage.insert(field.sidelined, [setCardVisibilityPublic(card)]);
  const playerId = field === G.playerTwoField ? (G.playerTwoId ?? '1') : (G.playerId ?? '0');
  const context = { playerId, previousZone, causeCardId, underCardMovement };
  triggerSidelineEntry(G, card, context);
  triggerUnderCardSideline(G, context);
}
