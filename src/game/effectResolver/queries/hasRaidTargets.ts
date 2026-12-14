import { CardInstance, Field, GameState } from '@core-types';
import { isRaidTargetMatch } from '@engine/utils';
import { isRaidPrerequisitesMet } from './checkRaidPrerequisites';
import { getEffectiveCardName } from './getEffectiveCardName';
export const hasRaidTargets = (
  field: Field,
  raidCard: CardInstance,
  context?: { G?: GameState; playerId?: string },
) => {
  if (
    context?.G &&
    context.playerId &&
    !isRaidPrerequisitesMet(context.G, raidCard, context.playerId)
  ) {
    return [];
  }
  const boundBaseId = getBoundBaseId(context?.G, raidCard.gameCardId);
  const nameContext = getRaidNameContext(context);
  return [
    ...field.energyLine.filter((card) => isRaidTargetMatch(raidCard, card, nameContext)),
    ...field.frontLine.filter((card) => isRaidTargetMatch(raidCard, card, nameContext)),
  ].filter((card) => !boundBaseId || card.gameCardId === boundBaseId);
};

function getBoundBaseId(G: GameState | undefined, cardId: string): string | undefined {
  if (G?.pendingPlayCard?.cardId !== cardId) return;
  const captured = G.pendingPlayCard.effectRaid;
  return captured && 'baseCardId' in captured ? captured.baseCardId : undefined;
}

function getRaidNameContext(context?: { G?: GameState; playerId?: string }) {
  const G = context?.G;
  const playerId = context?.playerId;
  if (!G || !playerId) return context;
  return {
    G,
    playerId,
    effectiveName: (card: CardInstance) => getEffectiveCardName(G, card, playerId),
  };
}
