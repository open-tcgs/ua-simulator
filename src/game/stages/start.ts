import { GameState, Events } from '../../types';
import { Ctx } from 'boardgame.io';
import { resolveCombatTriggers } from '../effectResolver';
import { orchestration } from '../moves/start';

import { handleResolutionResult } from './ability.utils';

export const processStartOfTurn = ({
  G,
  ctx,
  events,
  legacyReplay,
}: {
  G: GameState;
  ctx: Ctx;
  events: Events;
  legacyReplay?: true;
}) => {
  orchestration.processStartOfTurn(G, ctx.currentPlayer, ctx.turn, legacyReplay);

  if (G.pendingAbilities.length > 0 || G.triggerBuffer.length > 0) {
    const result = resolveCombatTriggers(G, ctx.currentPlayer);
    handleResolutionResult({ G, events, ctx, result });
  }
};
