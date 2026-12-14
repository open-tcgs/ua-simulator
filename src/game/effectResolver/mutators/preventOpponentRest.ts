import type { CardInstance, GameState, SwitchStateAction } from '@core-types';
import { liveEffectProviders } from '../queries/liveEffectProviders';
import { getTurnPlayerId } from '../queries/getTurnPlayerId';
import { hasPendingReadySkip } from '../automaticReady';

export function tryPreventOpponentRest(
  G: GameState,
  card: CardInstance,
  state: SwitchStateAction['state'] | number | undefined,
  owner: string,
  actor: string,
  sourceCardId: string,
): boolean {
  if (owner === actor || state === 'active' || (typeof state === 'number' && state <= 0))
    return false;
  const protection = liveEffectProviders(
    G,
    card,
    { playerId: owner, turnPlayerId: getTurnPlayerId(G) },
    {
      route: 'crossCard',
      selectAction: (action) =>
        action.type === 'replacementEffect' && action.effectType === 'preventOpponentRest',
    },
  );
  if (protection.next().done) return false;
  if (state === 'freeze') preserveFreeze(G, card, owner, actor, sourceCardId);
  return true;
}

function preserveFreeze(
  G: GameState,
  card: CardInstance,
  owner: string,
  actor: string,
  sourceCardId: string,
) {
  if (card.restForDuration > 0) {
    card.restForDuration = Math.max(card.restForDuration, 2);
    return;
  }
  if (hasPendingReadySkip(G, card.gameCardId, owner)) return;
  G.fieldEffects.push({
    type: 'stateChangeRestriction',
    restrictionKind: 'skipNextReady',
    targetCardId: card.gameCardId,
    targetOwner: owner,
    sourceCardId,
    playerId: actor,
    fromState: 'resting',
    toState: 'active',
    duringPhases: ['start', 'end'],
    duration: 'untilNextReady',
  });
}
