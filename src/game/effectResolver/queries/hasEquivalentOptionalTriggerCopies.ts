import { resolveCardDefinition } from '../../selectors/cardDefinitionResolver';
import type { CardAbility, GameState } from '@core-types';
import { isInteractiveAction } from '../logic/interactiveActions';
import { getPlayerField } from './getPlayerField';

function hasUninterruptedTriggerQueue(G: GameState): boolean {
  return G.triggerBuffer.length >= 2 && !G.pendingAbilities.length && !G.lifeTriggerWindows?.length;
}

function isOptionalNamedSidelineObserver(ability: CardAbility): boolean {
  const { triggerZones } = ability;
  return (
    ability.timing === 'onAttackEnd' &&
    Boolean(ability.namedOPT) &&
    Boolean(ability.optional) &&
    triggerZones?.length === 1 &&
    triggerZones[0] === 'sidelined'
  );
}

function resolvesWithoutFurtherInput(ability: CardAbility): boolean {
  return (
    !ability.cost &&
    !ability.optionalFallback &&
    !ability.choices?.length &&
    !ability.actions.some(isInteractiveAction)
  );
}

/** These sources share one opportunity, so their resolution order carries no game decision. */
export function hasEquivalentOptionalTriggerCopies(G: GameState, playerId: string): boolean {
  if (!hasUninterruptedTriggerQueue(G)) return false;

  const triggers = G.triggerBuffer;
  const first = triggers[0];
  const { ability } = first;
  const correlationId = first.context?.correlationId;
  if (
    !correlationId ||
    !isOptionalNamedSidelineObserver(ability) ||
    !resolvesWithoutFurtherInput(ability)
  ) {
    return false;
  }

  const sideline = getPlayerField(G, playerId).sidelined;
  const firstSource = sideline.find((card) => card.gameCardId === first.sourceCardId);
  if (!firstSource) return false;

  const printings = new Set([firstSource.cardNumber, ...(resolveCardDefinition(firstSource).alternateCardNumbers ?? [])]);
  const definition = JSON.stringify({ ...ability, id: '' });
  return (
    new Set(triggers.map((trigger) => trigger.sourceCardId)).size === triggers.length &&
    triggers.every(
      (trigger) =>
        trigger.playerId === playerId &&
        trigger.context?.correlationId === correlationId &&
        !trigger.context.preconfirmedOptional &&
        !trigger.originalCost &&
        !trigger.triggerSubstitutionDecision &&
        sideline.some(
          (card) =>
            card.gameCardId === trigger.sourceCardId &&
            (printings.has(card.cardNumber) ||
              resolveCardDefinition(card).alternateCardNumbers?.includes(firstSource.cardNumber)),
        ) &&
        JSON.stringify({ ...trigger.ability, id: '' }) === definition,
    )
  );
}
