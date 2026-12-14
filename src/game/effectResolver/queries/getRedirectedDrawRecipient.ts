import type { GameState } from '../../../types/gameState/state';
import { someResolvedFieldEffect } from '../resolvedFieldEffects';
import { getTurnPlayerId } from './getTurnPlayerId';
import { fieldEffectSources, liveEffectProviders } from './liveEffectProviders';

export function getRedirectedDrawRecipient(
  G: GameState,
  targetPlayerId: string,
  sourceControllerId: string,
): string {
  const opponentId =
    sourceControllerId === G.playerId
      ? G.playerTwoId
      : sourceControllerId === G.playerTwoId
        ? G.playerId
        : undefined;
  if (targetPlayerId !== opponentId) return targetPlayerId;

  if (
    someResolvedFieldEffect(
      G,
      'replacementEffect',
      (effect) => effect.playerId === sourceControllerId && effect.effectType === 'drawRedirect',
    )
  ) {
    return sourceControllerId;
  }

  const scope = {
    playerId: sourceControllerId,
    turnPlayerId: getTurnPlayerId(G) ?? G.turnPlayerId,
  };
  for (const card of fieldEffectSources(G, sourceControllerId, ['frontLine', 'energyLine'])) {
    const providers = liveEffectProviders(G, card, scope, {
      route: 'crossCard',
      selectAction: (action) =>
        action.type === 'replacementEffect' && action.effectType === 'drawRedirect',
    });
    if (!providers.next().done) return sourceControllerId;
  }
  return targetPlayerId;
}
