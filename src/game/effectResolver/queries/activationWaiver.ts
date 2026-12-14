import type { CardAbility, CardInstance, GameState, PendingAbility } from '@core-types';
import { getOperationFieldEffects } from '../operationFieldEffects';
import { matchesAnyOfEntry } from './cardMatch/evaluators/composite';

/** Match at activation, including cards that entered after the grant resolved. */
export function quoteActivationWaiver(
  G: GameState,
  card: CardInstance,
  ability: CardAbility,
  playerId: string,
) {
  if (ability.timing !== 'activateMain' || ability.cost?.ap !== 1) return;
  const grant = getOperationFieldEffects(G, 'costReplacement', playerId).find(
    (effect) =>
      effect.id &&
      effect.timing === ability.timing &&
      effect.restrictions &&
      matchesAnyOfEntry(card, effect.restrictions, {
        G,
        playerId,
        sourceCardId: effect.sourceCardId,
      }),
  );
  if (!grant?.id) return;
  const cost = { ...ability.cost };
  delete cost.ap;
  return { id: grant.id, cost };
}

/** Only a committed activation spends the quoted grant. Interactive costs can re-enter. */
export function commitActivationWaiver(G: GameState, pending: PendingAbility) {
  const id = pending.activationWaiverId;
  if (!id) return;
  G.fieldEffects = G.fieldEffects.filter(
    (effect) => effect.type !== 'costReplacement' || effect.id !== id,
  );
  delete pending.activationWaiverId;
}
