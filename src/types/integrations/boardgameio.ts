import { TurnOrder, INVALID_MOVE } from 'boardgame.io/core';
import { Ctx, PlayerID, ActivePlayers } from 'boardgame.io';
import type { RandomAPI } from 'boardgame.io/dist/types/src/plugins/random/random';
import type { EventsAPI } from 'boardgame.io/dist/types/src/plugins/plugin-events';
import type { ActivePlayersArg } from 'boardgame.io/dist/types/src/types';

export { TurnOrder, INVALID_MOVE };
export type { Ctx, PlayerID, ActivePlayers, ActivePlayersArg };
export type { RandomAPI };

export type Events = EventsAPI;

export interface SetupProps {
  ctx: Ctx;
  random: RandomAPI;
  events: Events;
  log: {
    setMetadata: (metadata: unknown) => void;
  };
  [key: string]: unknown;
}
