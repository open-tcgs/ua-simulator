import { vi } from 'vitest';
import type { ActivePlayersArg, RandomAPI, Stage } from '@core-types';
import type { Ctx } from 'boardgame.io';
import { createTestCtx, createTestGameState, createTestEvents } from './factories';

export function setupChoiceTest() {
  const G = createTestGameState();
  const ctx = createTestCtx({
    currentPlayer: '0',
    playOrder: ['0', '1'],
    phase: 'play',
  });

  const events = createTestEvents();
  const originalSetStage = events.setStage;
  events.setStage = vi.fn((stage: string) => {
    G.stage = stage as Stage;
    originalSetStage(stage);
  });

  const originalSetActivePlayers = events.setActivePlayers;
  events.setActivePlayers = vi.fn((val: ActivePlayersArg) => {
    ctx.activePlayers = val as Ctx['activePlayers'];
    originalSetActivePlayers(val);
  });

  const log = { set: vi.fn(), get: vi.fn(), setMetadata: vi.fn() };
  const random: RandomAPI = {
    Die: vi.fn(),
    Number: vi.fn(),
    Shuffle: vi.fn(),
    D4: vi.fn(),
    D6: vi.fn(),
    D10: vi.fn(),
    D12: vi.fn(),
    D20: vi.fn(),
  };
  const playerID = '0';

  return { G, ctx, events, log, random, playerID };
}
